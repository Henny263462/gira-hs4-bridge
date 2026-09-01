import { createHash, timingSafeEqual, X509Certificate } from "node:crypto";
import { Agent as HttpsAgent } from "node:https";
import { connect as tlsConnect, getCACertificates } from "node:tls";
import type { ConnectionOptions, TLSSocket } from "node:tls";
import { TlsError } from "@gira-hs/model";
import type { TlsConfig } from "@gira-hs/model";

export function normalizeFingerprint(value: string): string {
  return value.replace(/[^0-9a-f]/gi, "").toLowerCase();
}

export function sha256Fingerprint(certDer: Buffer | ArrayBuffer): string {
  const bytes = Buffer.isBuffer(certDer) ? certDer : Buffer.from(new Uint8Array(certDer));
  return createHash("sha256").update(bytes).digest("hex");
}

export function formatFingerprint(value: string): string {
  const hex = normalizeFingerprint(value);
  return (hex.match(/.{1,2}/g) ?? []).join(":").toUpperCase();
}

export const UNTRUSTED_CERT_HINT =
  "HomeServer certificate is not trusted. Pin the SHA-256 fingerprint (Connections → Read certificate) or provide a CA PEM. Node.js does not use the Windows certificate store unless system CA trust is enabled.";

export function explainTlsError(error: unknown): TlsError {
  if (error instanceof TlsError) {
    if (
      /unable to verify the first certificate|UNABLE_TO_VERIFY_LEAF_SIGNATURE|self[- ]signed|CERT_UNTRUSTED/i.test(
        error.message,
      )
    ) {
      return new TlsError(UNTRUSTED_CERT_HINT, { cause: error });
    }
    return error;
  }
  const message = error instanceof Error ? error.message : String(error);
  if (
    /unable to verify the first certificate|UNABLE_TO_VERIFY_LEAF_SIGNATURE|self[- ]signed|CERT_UNTRUSTED/i.test(
      message,
    )
  ) {
    return new TlsError(UNTRUSTED_CERT_HINT, { cause: error });
  }
  return new TlsError(message, { cause: error });
}

export function fingerprintsEqual(actual: string, expected: string): boolean {
  const left = Buffer.from(normalizeFingerprint(actual), "hex");
  const right = Buffer.from(normalizeFingerprint(expected), "hex");
  if (left.length === 0 || left.length !== right.length) {
    return false;
  }
  return timingSafeEqual(left, right);
}

export function createTlsOptions(host: string, tls: TlsConfig): ConnectionOptions {
  const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":");
  const fingerprint = tls.fingerprintSha256
    ? normalizeFingerprint(tls.fingerprintSha256)
    : undefined;

  const options: ConnectionOptions = {
    minVersion: "TLSv1.2",
    // RFC 6066: do not set SNI to an IP address.
    servername: isIp ? undefined : host,
  };

  if (tls.caPem) {
    options.ca = tls.caPem;
  } else if (tls.useSystemCa) {
    try {
      options.ca = [...getCACertificates("bundled"), ...getCACertificates("system")];
    } catch {
      // Keep Node's default store if the OS CA API is unavailable.
    }
  }

  if (fingerprint) {
    // CA verification is skipped; pin the peer cert in assertTlsPeer after handshake.
    options.rejectUnauthorized = false;
    options.checkServerIdentity = () => undefined;
    return options;
  }

  options.rejectUnauthorized = true;
  return options;
}

export function peerCertificateDer(socket: TLSSocket): Buffer | undefined {
  const cert = socket.getPeerCertificate(true);
  if (cert?.raw) {
    return Buffer.from(cert.raw);
  }
  return undefined;
}

/**
 * Fingerprint pinning must not depend on Node having already accepted a CA chain.
 * Call this after the TLS handshake, then abort on mismatch.
 */
export function assertTlsPeer(socket: TLSSocket, tls: TlsConfig): void {
  const der = peerCertificateDer(socket);
  if (!der) {
    throw new TlsError("TLS handshake produced no peer certificate");
  }
  if (tls.fingerprintSha256) {
    const actual = sha256Fingerprint(der);
    const expected = normalizeFingerprint(tls.fingerprintSha256);
    if (!fingerprintsEqual(actual, expected)) {
      throw new TlsError(`TLS fingerprint mismatch: expected ${expected}, got ${actual}`);
    }
    return;
  }
  if (!socket.authorized) {
    const reason =
      typeof socket.authorizationError === "string"
        ? socket.authorizationError
        : socket.authorizationError instanceof Error
          ? socket.authorizationError.message
          : "untrusted certificate";
    throw new TlsError(reason);
  }
}

export function assertTrustedCertificate(certDer: Buffer, tls: TlsConfig): void {
  if (tls.fingerprintSha256) {
    const actual = sha256Fingerprint(certDer);
    const expected = normalizeFingerprint(tls.fingerprintSha256);
    if (!fingerprintsEqual(actual, expected)) {
      throw new TlsError(`TLS fingerprint mismatch: expected ${expected}, got ${actual}`);
    }
    return;
  }
  void new X509Certificate(certDer);
}

export function isTlsFailure(error: unknown): boolean {
  let current = error;
  for (let i = 0; i < 6; i += 1) {
    if (current instanceof TlsError) {
      return true;
    }
    if (current instanceof Error && /fingerprint|certificate|SSL|TLS/i.test(current.message)) {
      return true;
    }
    if (current instanceof Error && current.cause) {
      current = current.cause;
      continue;
    }
    break;
  }
  return false;
}

export function createPinnedHttpsAgent(host: string, tls: TlsConfig): HttpsAgent {
  const base = createTlsOptions(host, tls);
  const agent = new HttpsAgent({ ...base, keepAlive: false });
  const original = agent.createConnection.bind(agent);
  agent.createConnection = (options, callback) => {
    return original({ ...options, ...base }, (error, socket) => {
      if (error || !socket) {
        const failed = error
          ? isTlsFailure(error)
            ? explainTlsError(error)
            : error
          : new TlsError("TLS connection failed");
        callback?.(failed, socket);
        return;
      }
      try {
        assertTlsPeer(socket as TLSSocket, tls);
        callback?.(null, socket);
      } catch (cause) {
        const wrapped =
          cause instanceof Error
            ? explainTlsError(cause)
            : new TlsError("TLS peer verification failed");
        callback?.(wrapped, socket);
        socket.destroy();
      }
    });
  };
  return agent;
}

export interface TlsProbeResult {
  fingerprintSha256: string;
  subject: string;
  issuer: string;
  validFrom: string;
  validTo: string;
  authorized: boolean;
}

function certName(value: Record<string, unknown> | undefined): string {
  if (!value) {
    return "";
  }
  const cn = value.CN ?? value.cn;
  if (typeof cn === "string" && cn) {
    return cn;
  }
  return Object.values(value)
    .filter((item): item is string => typeof item === "string")
    .join(", ");
}

/** Observes the peer certificate without trusting it for application traffic. */
export async function probeTlsCertificate(
  host: string,
  port: number,
  timeoutMs = 8_000,
): Promise<TlsProbeResult> {
  const isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":");
  return await new Promise((resolve, reject) => {
    const socket = tlsConnect({
      host,
      port,
      servername: isIp ? undefined : host,
      minVersion: "TLSv1.2",
      rejectUnauthorized: false,
      timeout: timeoutMs,
    });
    const fail = (error: unknown): void => {
      socket.destroy();
      reject(explainTlsError(error));
    };
    socket.once("error", fail);
    socket.once("timeout", () => fail(new TlsError("TLS probe timed out")));
    socket.once("secureConnect", () => {
      try {
        const cert = socket.getPeerCertificate(true);
        if (!cert?.raw) {
          fail(new TlsError("TLS probe produced no peer certificate"));
          return;
        }
        const result: TlsProbeResult = {
          fingerprintSha256: sha256Fingerprint(Buffer.from(cert.raw)),
          subject: certName(cert.subject as Record<string, unknown>),
          issuer: certName(cert.issuer as Record<string, unknown>),
          validFrom: String(cert.valid_from ?? ""),
          validTo: String(cert.valid_to ?? ""),
          authorized: socket.authorized,
        };
        socket.end();
        resolve(result);
      } catch (error) {
        fail(error);
      }
    });
  });
}
