import { createHash, X509Certificate } from "node:crypto";
import type { ConnectionOptions } from "node:tls";
import { TlsError } from "@gira-hs/model";
import type { TlsConfig } from "@gira-hs/model";

export function normalizeFingerprint(value: string): string {
  return value.replace(/[^0-9a-f]/gi, "").toLowerCase();
}

export function sha256Fingerprint(certDer: Buffer | ArrayBuffer): string {
  const bytes = Buffer.isBuffer(certDer) ? certDer : Buffer.from(new Uint8Array(certDer));
  return createHash("sha256").update(bytes).digest("hex");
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
  }

  if (fingerprint) {
    options.rejectUnauthorized = false;
    options.checkServerIdentity = (_hostname, cert) => {
      const x509 = new X509Certificate(cert.raw);
      const actual = sha256Fingerprint(x509.raw);
      if (actual !== fingerprint) {
        throw new TlsError(`TLS fingerprint mismatch: expected ${fingerprint}, got ${actual}`);
      }
      return undefined;
    };
    return options;
  }

  options.rejectUnauthorized = true;
  return options;
}

export function assertTrustedCertificate(certDer: Buffer, tls: TlsConfig): void {
  const actual = sha256Fingerprint(certDer);
  if (tls.fingerprintSha256) {
    const expected = normalizeFingerprint(tls.fingerprintSha256);
    if (actual !== expected) {
      throw new TlsError(`TLS fingerprint mismatch: expected ${expected}, got ${actual}`);
    }
    return;
  }
}
