import { createServer } from "node:https";
import { X509Certificate } from "node:crypto";
import type { Server } from "node:https";
import type { IncomingMessage, ServerResponse } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { encodeFrame, encodeScanRequest, QC_TYPE } from "./codec.ts";
import { generateSelfSignedTls } from "./self-signed.ts";
import { sha256Fingerprint } from "./tls.ts";

export interface FakeHomeServerOptions {
  username?: string;
  password?: string;
  projectId?: string;
  sessionKey?: string;
  userGroup?: number;
  projectXml?: string;
  templatesXml?: string;
  pluginXml?: string;
  values?: Record<string, { value: string | number; isString?: boolean }>;
  designId?: string;
  extraDesignIds?: string[];
  omitConfigXml?: boolean;
}

export interface FakeHomeServerInfo {
  host: string;
  port: number;
  fingerprint: string;
  certPem: string;
}

export class FakeHomeServer {
  readonly username: string;
  readonly password: string;
  projectId: string;
  sessionKey: string;
  userGroup: number;
  projectXml: string;
  templatesXml: string;
  pluginXml?: string;
  values: Record<string, { value: string | number; isString?: boolean }>;
  designId: string;
  extraDesignIds: string[];
  omitConfigXml: boolean;
  writes: Array<{ ko: string; value: string }> = [];
  holdScan = false;

  private server: Server | undefined;
  private wss: WebSocketServer | undefined;
  private info: FakeHomeServerInfo | undefined;
  private sockets = new Set<WebSocket>();

  constructor(options: FakeHomeServerOptions = {}) {
    this.username = options.username ?? "lab-user";
    this.password = options.password ?? "lab-pass";
    this.projectId = options.projectId ?? "synthetic-project-1";
    this.sessionKey = options.sessionKey ?? "synthetic-session-key";
    this.userGroup = options.userGroup ?? 1;
    this.projectXml = options.projectXml ?? "";
    this.templatesXml = options.templatesXml ?? "";
    this.pluginXml = options.pluginXml;
    this.values = options.values ?? {};
    this.designId = options.designId ?? "4";
    this.extraDesignIds = options.extraDesignIds ?? [];
    this.omitConfigXml = options.omitConfigXml ?? false;
  }

  get address(): FakeHomeServerInfo {
    if (!this.info) {
      throw new Error("Fake HomeServer is not started");
    }
    return this.info;
  }

  async start(): Promise<FakeHomeServerInfo> {
    const tls = await generateSelfSignedTls("127.0.0.1");
    const cert = new X509Certificate(tls.certPem);
    const fingerprint = sha256Fingerprint(cert.raw);

    this.server = createServer({ key: tls.keyPem, cert: tls.certPem }, (req, res) =>
      this.handleHttp(req, res),
    );
    this.wss = new WebSocketServer({ noServer: true });

    this.server.on("upgrade", (request, socket, head) => {
      if (request.url !== "/quad/ws") {
        socket.destroy();
        return;
      }
      if (!this.authorized(request.headers.authorization)) {
        socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }
      this.wss?.handleUpgrade(request, socket, head, (ws) => {
        this.sockets.add(ws);
        ws.on("close", () => this.sockets.delete(ws));
        ws.on("message", (data) =>
          this.handleQc(ws, Buffer.isBuffer(data) ? data : Buffer.from(data as ArrayBuffer)),
        );
        ws.on("ping", () => {
          ws.pong();
        });
        const session = encodeFrame(QC_TYPE.SESSION, [
          this.sessionKey,
          this.projectId,
          String(this.userGroup),
          "0",
          "1",
          "",
          "synthetic-system",
        ]);
        ws.send(session);
      });
    });

    await new Promise<void>((resolve, reject) => {
      const port = 19000 + Math.floor(Math.random() * 1000);
      this.server?.once("error", reject);
      this.server?.listen(port, "127.0.0.1", () => resolve());
    });
    const address = this.server.address();
    if (!address || typeof address === "string") {
      throw new Error("Fake HomeServer failed to bind");
    }
    this.info = { host: "127.0.0.1", port: address.port, fingerprint, certPem: tls.certPem };
    return this.info;
  }

  async stop(): Promise<void> {
    for (const socket of this.sockets) {
      socket.close();
    }
    this.sockets.clear();
    if (this.wss) {
      await new Promise<void>((resolve) => this.wss?.close(() => resolve()));
    }
    if (this.server) {
      await new Promise<void>((resolve, reject) => {
        this.server?.close((error) => (error ? reject(error) : resolve()));
      });
    }
    this.server = undefined;
    this.wss = undefined;
    this.info = undefined;
  }

  disconnectClients(): void {
    for (const socket of this.sockets) {
      socket.close();
    }
  }

  private authorized(header: string | undefined): boolean {
    if (!header?.startsWith("Basic ")) {
      return false;
    }
    const decoded = Buffer.from(header.slice(6), "base64").toString("utf8");
    return decoded === `${this.username}:${this.password}`;
  }

  private handleHttp(req: IncomingMessage, res: ServerResponse): void {
    const url = new URL(req.url ?? "/", "https://127.0.0.1");
    const query = url.search.replace(/^\?/, "");
    if (query && !query.includes("=") && query !== this.sessionKey) {
      res.statusCode = 401;
      res.end("invalid session");
      return;
    }

    if (req.method === "POST" && url.pathname === "/api/v2/clients") {
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ token: "rest-token-lab" }));
      return;
    }

    if (url.pathname === "/api/v2/uiconfig") {
      const token = url.searchParams.get("token");
      if (token !== "rest-token-lab") {
        res.statusCode = 401;
        res.end(JSON.stringify({ error: "invalidAuth" }));
        return;
      }
      res.statusCode = 200;
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          uid: "uiconfig-1",
          functions: [
            {
              uid: "f101",
              displayName: "Lab Light",
              functionType: "de.gira.schema.functions.Switch",
              dataPoints: [{ uid: "a2242", name: "OnOff", canRead: true, canWrite: true }],
            },
          ],
        }),
      );
      return;
    }

    const map: Record<string, string | undefined> = {
      "/quad/client/client_project.xml": this.projectXml,
      ...(this.omitConfigXml
        ? {}
        : { "/quad/client/config.xml": `<config><design key="${this.designId}"/></config>` }),
      [`/quad/client/design_${this.designId}/client_templates.xml`]: this.templatesXml,
      ...Object.fromEntries(
        this.extraDesignIds.map((id) => [
          `/quad/client/design_${id}/client_templates.xml`,
          this.templatesXml,
        ]),
      ),
      "/quad/client/quad_plugin.xml": this.pluginXml,
      "/api/v2/": JSON.stringify({
        info: "GDS-REST-API",
        version: "2",
        deviceType: "GIGSRVHS04",
      }),
    };

    const body = map[url.pathname];
    if (body === undefined) {
      res.statusCode = 404;
      res.end("not found");
      return;
    }
    res.statusCode = 200;
    res.setHeader(
      "Content-Type",
      url.pathname.endsWith(".xml") ? "application/xml" : "application/json",
    );
    res.end(body);
  }

  private handleQc(ws: WebSocket, data: Buffer): void {
    const raw = data.toString("utf8");
    const type = Number(raw.split("|")[0]);
    if (type === QC_TYPE.SCAN_REQUEST || raw.startsWith("94")) {
      if (this.holdScan) {
        return;
      }
      for (const [ko, entry] of Object.entries(this.values)) {
        const isString = entry.isString ? "1" : "0";
        ws.send(encodeFrame(QC_TYPE.SCAN_VALUE, [ko, String(entry.value), isString]));
      }
      ws.send(Buffer.from("95", "utf8"));
      return;
    }
    if (type === QC_TYPE.VALUE) {
      const parts = raw.split("|");
      const ko = parts[1] ?? "";
      const value = parts[2] ?? "";
      this.writes.push({ ko, value });
      this.values[ko] = { value, isString: Number.isNaN(Number(value)) };
      ws.send(encodeFrame(QC_TYPE.VALUE, [ko, value, Number.isNaN(Number(value)) ? "1" : "0"]));
    }
    void encodeScanRequest;
  }
}
