import { request as httpsRequest } from "node:https";
import type { TLSSocket } from "node:tls";
import { AuthenticationError, ProjectDownloadError, TlsError } from "@gira-hs/model";
import type { Logger, TlsConfig } from "@gira-hs/model";
import { redactUrl } from "@gira-hs/model";
import { createPinnedHttpsAgent, isTlsFailure, assertTlsPeer } from "./tls.ts";

export const HTTP_LIMITS = {
  xml: 8 * 1024 * 1024,
  zip: 8 * 1024 * 1024,
  json: 2 * 1024 * 1024,
  default: 8 * 1024 * 1024,
} as const;

export interface HsHttpRequest {
  host: string;
  port: number;
  path: string;
  username?: string;
  password?: string;
  sessionKey?: string;
  tls: TlsConfig;
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: string;
  headers?: Record<string, string>;
  acceptMissing?: boolean;
  maxBytes?: number;
}

export interface HsHttpResponse {
  status: number;
  body: Buffer;
  contentType: string;
}

function basicAuth(username: string, password: string): string {
  return `Basic ${Buffer.from(`${username}:${password}`, "utf8").toString("base64")}`;
}

export function maxBytesForPath(path: string): number {
  const pathname = path.split("?")[0] ?? path;
  if (pathname.endsWith(".zip")) {
    return HTTP_LIMITS.zip;
  }
  if (pathname.endsWith(".xml")) {
    return HTTP_LIMITS.xml;
  }
  if (pathname.includes("/api/")) {
    return HTTP_LIMITS.json;
  }
  return HTTP_LIMITS.default;
}

export class HsHttpClient {
  constructor(private readonly logger: Logger) {}

  request(req: HsHttpRequest): Promise<HsHttpResponse> {
    const path = req.sessionKey ? `${req.path}?${encodeURIComponent(req.sessionKey)}` : req.path;
    const agent = createPinnedHttpsAgent(req.host, req.tls);
    const headers: Record<string, string> = {
      Accept: "*/*",
      ...req.headers,
    };
    if (req.username !== undefined && req.password !== undefined) {
      headers.Authorization = basicAuth(req.username, req.password);
    }
    if (req.body) {
      headers["Content-Length"] = String(Buffer.byteLength(req.body));
    }
    const limit = req.maxBytes ?? maxBytesForPath(req.path);

    this.logger.debug("HTTPS request", {
      method: req.method ?? "GET",
      url: redactUrl(`https://${req.host}:${req.port}${path}`),
    });

    return new Promise((resolve, reject) => {
      let settled = false;
      const succeed = (value: HsHttpResponse): void => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      const fail = (error: Error): void => {
        if (settled) return;
        settled = true;
        reject(error);
      };
      let tlsVerified = false;
      let pending: HsHttpResponse | undefined;
      const maybeSucceed = (value?: HsHttpResponse): void => {
        if (value) {
          pending = value;
        }
        if (tlsVerified && pending) {
          succeed(pending);
        }
      };
      const request = httpsRequest(
        {
          host: req.host,
          port: req.port,
          path,
          method: req.method ?? "GET",
          headers,
          agent,
        },
        (response) => {
          const chunks: Buffer[] = [];
          let size = 0;
          response.on("data", (chunk: Buffer) => {
            size += chunk.byteLength;
            if (size > limit) {
              request.destroy();
              fail(
                new ProjectDownloadError(
                  `HomeServer HTTP body exceeded ${limit} bytes for ${req.path}`,
                ),
              );
              return;
            }
            chunks.push(chunk);
          });
          response.on("end", () => {
            const status = response.statusCode ?? 0;
            const body = Buffer.concat(chunks);
            const contentType = String(response.headers["content-type"] ?? "");
            if (req.acceptMissing && (status === 403 || status === 404)) {
              maybeSucceed({ status, body, contentType });
              return;
            }
            if (status === 401 || status === 403) {
              fail(new AuthenticationError(`HomeServer HTTP ${status}`));
              return;
            }
            if (status >= 400) {
              fail(new ProjectDownloadError(`HomeServer HTTP ${status} for ${req.path}`));
              return;
            }
            maybeSucceed({ status, body, contentType });
          });
        },
      );
      request.on("socket", (socket) => {
        const tlsSocket = socket as TLSSocket;
        const verify = (): void => {
          try {
            assertTlsPeer(tlsSocket, req.tls);
            tlsVerified = true;
            maybeSucceed();
          } catch (error) {
            tlsSocket.destroy();
            request.destroy();
            fail(
              error instanceof TlsError
                ? error
                : new TlsError("TLS peer verification failed", { cause: error }),
            );
          }
        };
        if (tlsSocket.getPeerCertificate?.(true)?.raw) {
          verify();
        } else {
          tlsSocket.once("secureConnect", verify);
        }
      });
      request.on("error", (error) => {
        if (isTlsFailure(error)) {
          fail(error instanceof TlsError ? error : new TlsError(error.message, { cause: error }));
          return;
        }
        fail(new ProjectDownloadError(`HTTPS request failed for ${req.path}`, { cause: error }));
      });
      if (req.body) {
        request.write(req.body);
      }
      request.end();
    });
  }
}
