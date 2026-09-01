import { request as httpsRequest } from "node:https";
import { AuthenticationError, ProjectDownloadError } from "@gira-hs/model";
import type { Logger, TlsConfig } from "@gira-hs/model";
import { redactUrl } from "@gira-hs/model";
import { createTlsOptions } from "./tls.ts";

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
}

export interface HsHttpResponse {
  status: number;
  body: Buffer;
  contentType: string;
}

function basicAuth(username: string, password: string): string {
  return `Basic ${Buffer.from(`${username}:${password}`, "utf8").toString("base64")}`;
}

export class HsHttpClient {
  constructor(private readonly logger: Logger) {}

  request(req: HsHttpRequest): Promise<HsHttpResponse> {
    const path = req.sessionKey ? `${req.path}?${encodeURIComponent(req.sessionKey)}` : req.path;
    const tls = createTlsOptions(req.host, req.tls);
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

    this.logger.debug("HTTPS request", {
      method: req.method ?? "GET",
      url: redactUrl(`https://${req.host}:${req.port}${path}`),
    });

    return new Promise((resolve, reject) => {
      const request = httpsRequest(
        {
          host: req.host,
          port: req.port,
          path,
          method: req.method ?? "GET",
          headers,
          ...tls,
        },
        (response) => {
          const chunks: Buffer[] = [];
          response.on("data", (chunk: Buffer) => chunks.push(chunk));
          response.on("end", () => {
            const status = response.statusCode ?? 0;
            const body = Buffer.concat(chunks);
            const contentType = String(response.headers["content-type"] ?? "");
            if (req.acceptMissing && (status === 403 || status === 404)) {
              resolve({ status, body, contentType });
              return;
            }
            if (status === 401 || status === 403) {
              reject(new AuthenticationError(`HomeServer HTTP ${status}`));
              return;
            }
            if (status >= 400) {
              reject(new ProjectDownloadError(`HomeServer HTTP ${status} for ${req.path}`));
              return;
            }
            resolve({ status, body, contentType });
          });
        },
      );
      request.on("error", (error) => {
        reject(new ProjectDownloadError(`HTTPS request failed for ${req.path}`, { cause: error }));
      });
      if (req.body) {
        request.write(req.body);
      }
      request.end();
    });
  }
}
