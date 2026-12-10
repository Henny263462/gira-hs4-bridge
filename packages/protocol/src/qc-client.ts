import { EventEmitter } from "node:events";
import type { IncomingMessage } from "node:http";
import type { TLSSocket } from "node:tls";
import WebSocket from "ws";
import { AuthenticationError, ConnectionError, ProtocolError, TlsError } from "@gira-hs/model";
import type { ConnectionConfig, Logger, QcSession } from "@gira-hs/model";
import {
  decodeFrame,
  decodeMessage,
  encodeScanRequest,
  encodeTimePing,
  encodeWrite,
  QC_TYPE,
} from "./codec.ts";
import type { QcDecoded } from "./codec.ts";
import { createPinnedHttpsAgent, isTlsFailure, assertTlsPeer, explainTlsError } from "./tls.ts";

export type QcClientEvents = {
  message: [QcDecoded];
  session: [QcSession];
  close: [code: number, reason: string];
  error: [error: Error];
  ping: [];
};

const WATCHDOG_MS = 25_000;
const PING_INTERVAL_MS = 20_000;

export class QcClient extends EventEmitter {
  private socket: WebSocket | undefined;
  private watchdog: ReturnType<typeof setInterval> | undefined;
  private pingTimer: ReturnType<typeof setInterval> | undefined;
  private lastActivity = 0;

  constructor(
    private readonly config: ConnectionConfig,
    private readonly logger: Logger,
  ) {
    super();
    // EventEmitter throws uncaught if "error" is emitted with no listeners.
    this.on("error", (error: Error) => {
      this.logger.warn("QC client error", { error: error.message });
    });
  }

  async connect(): Promise<void> {
    const url = `wss://${this.config.host}:${this.config.port}/quad/ws`;
    const authorization = `Basic ${Buffer.from(`${this.config.username}:${this.config.password}`, "utf8").toString("base64")}`;

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const succeed = (): void => {
        if (settled) return;
        settled = true;
        resolve();
      };
      const fail = (error: Error): void => {
        if (settled) return;
        settled = true;
        reject(error);
      };
      const socket = new WebSocket(url, {
        agent: createPinnedHttpsAgent(this.config.host, this.config.tls),
        headers: { Authorization: authorization },
      });
      this.socket = socket;

      const onUpgradeError = (response: IncomingMessage): void => {
        response.resume();
        if (response.statusCode === 401) {
          fail(
            new AuthenticationError(
              "WebSocket upgrade HTTP 401: HomeServer rejected username or password",
            ),
          );
          return;
        }
        if (response.statusCode === 403) {
          // HS 4.13 answers 403 before checking credentials when the QC user is
          // locked, lacks QuadClient rights, or the client IP is blocked after
          // repeated failed logins.
          fail(
            new AuthenticationError(
              "WebSocket upgrade HTTP 403: HomeServer refused access (wrong credentials, user without QuadClient rights, or this IP is blocked after failed logins)",
            ),
          );
          return;
        }
        if (response.statusCode === 503) {
          const retryAfter = Number(response.headers["retry-after"]);
          fail(
            new ConnectionError(
              `WebSocket upgrade HTTP 503: HomeServer is throttling connections${Number.isFinite(retryAfter) ? ` (retry after ${retryAfter}s)` : ""}`,
              { retryable: true },
            ),
          );
          return;
        }
        fail(new ConnectionError(`WebSocket upgrade HTTP ${response.statusCode ?? 0}`));
      };

      socket.once("unexpected-response", (_req, response) => {
        onUpgradeError(response);
      });

      socket.on("upgrade", (response) => {
        try {
          assertTlsPeer(response.socket as TLSSocket, this.config.tls);
        } catch (error) {
          socket.terminate();
          fail(
            error instanceof TlsError
              ? error
              : new TlsError("TLS peer verification failed", { cause: error }),
          );
        }
      });

      socket.once("open", () => {
        try {
          const tlsSocket = (socket as WebSocket & { _socket?: TLSSocket })._socket;
          if (tlsSocket) {
            assertTlsPeer(tlsSocket, this.config.tls);
          }
        } catch (error) {
          socket.terminate();
          fail(
            error instanceof TlsError
              ? error
              : new TlsError("TLS peer verification failed", { cause: error }),
          );
          return;
        }
        this.lastActivity = Date.now();
        this.startKeepalive();
        this.logger.info("QC WebSocket connected", {
          host: this.config.host,
          port: this.config.port,
        });
        succeed();
      });

      socket.on("message", (data, isBinary) => {
        this.lastActivity = Date.now();
        const buffer = Array.isArray(data)
          ? Buffer.concat(data)
          : Buffer.isBuffer(data)
            ? data
            : Buffer.from(data as ArrayBuffer);
        void isBinary;
        try {
          const envelope = decodeFrame(buffer);
          if (envelope.type === QC_TYPE.IGNORED) {
            this.logger.debug("Ignoring QC type 99");
            return;
          }
          const decoded = decodeMessage(envelope);
          this.logger.debug("QC message", { type: envelope.type });
          this.emit("message", decoded);
          if (decoded.type === 93 && "session" in decoded) {
            this.emit("session", decoded.session);
          }
        } catch (error) {
          this.emit(
            "error",
            error instanceof Error ? error : new ProtocolError("QC decode failed"),
          );
        }
      });

      socket.on("ping", () => {
        this.lastActivity = Date.now();
        this.emit("ping");
        this.sendBuffer(encodeTimePing());
      });

      socket.on("error", (error) => {
        const wrapped = isTlsFailure(error)
          ? explainTlsError(error)
          : new ConnectionError("QC WebSocket error", { cause: error });
        if (!settled) {
          fail(wrapped);
          return;
        }
        this.emit("error", wrapped);
      });

      socket.on("close", (code, reason) => {
        this.stopKeepalive();
        this.emit("close", code, reason.toString("utf8"));
      });
    });
  }

  disconnect(): void {
    this.stopKeepalive();
    this.socket?.close();
    this.socket = undefined;
  }

  get connected(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  requestScan(): void {
    this.sendBuffer(encodeScanRequest());
  }

  writeKo(ko: string, value: string | number): void {
    this.sendBuffer(encodeWrite(ko, value));
  }

  sendTimePing(): void {
    this.sendBuffer(encodeTimePing());
  }

  private sendBuffer(data: Buffer): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      throw new ConnectionError("QC WebSocket is not open");
    }
    this.socket.send(data);
  }

  private startKeepalive(): void {
    this.stopKeepalive();
    this.pingTimer = setInterval(() => {
      if (this.socket?.readyState === WebSocket.OPEN) {
        this.socket.ping();
      }
    }, PING_INTERVAL_MS);
    this.watchdog = setInterval(() => {
      if (Date.now() - this.lastActivity > WATCHDOG_MS) {
        this.logger.warn("QC watchdog timeout, closing socket");
        this.socket?.terminate();
      }
    }, 5_000);
  }

  private stopKeepalive(): void {
    if (this.watchdog) {
      clearInterval(this.watchdog);
      this.watchdog = undefined;
    }
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = undefined;
    }
  }
}

export type QcClientEventMap = QcClientEvents;
