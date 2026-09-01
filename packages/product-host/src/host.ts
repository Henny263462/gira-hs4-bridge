import { existsSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import type { Server as HttpServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getRequestListener } from "@hono/node-server";
import type { WebSocketServer } from "ws";
import { createLogger } from "@gira-hs/model";
import type { Logger } from "@gira-hs/model";
import type { ProductHostMode } from "@gira-hs/api-contract";
import { createApp, SetupGate } from "./app.ts";
import { BridgeManager } from "./bridge.ts";
import { allowedOrigins, isLoopbackBind } from "./origin.ts";
import { FileStores } from "./persistence/stores.ts";
import { attachWebSocket } from "./ws.ts";

export interface GiraProductHostOptions {
  dataDir: string;
  bind?: string;
  port?: number;
  logger?: Logger;
  mode: ProductHostMode;
  webDir?: string;
  devOrigin?: string;
  trustProxy?: boolean;
  https?: { cert: string; key: string };
  managementEnabled?: boolean;
}

export class GiraProductHost {
  readonly mode: ProductHostMode;
  readonly bind: string;
  readonly dataDir: string;
  readonly stores: FileStores;
  readonly bridge: BridgeManager;
  readonly app: ReturnType<typeof createApp>;
  private readonly logger: Logger;
  private readonly portWanted: number;
  private readonly webDir?: string;
  private readonly devOrigin?: string;
  private readonly trustProxy: boolean;
  private readonly https?: { cert: string; key: string };
  private readonly managementEnabled: boolean;
  private server: HttpServer | undefined;
  private wss: WebSocketServer | undefined;
  private listeningPort = 0;

  constructor(options: GiraProductHostOptions) {
    this.mode = options.mode;
    this.dataDir = options.dataDir;
    this.bind = options.bind ?? process.env.GIRA_HS_BIND ?? "127.0.0.1";
    this.portWanted = options.port ?? Number(process.env.GIRA_HS_HTTP_PORT ?? 8787);
    this.logger = options.logger ?? createLogger({ name: `gira-hs:${options.mode}` });
    this.devOrigin = options.devOrigin ?? process.env.GIRA_HS_DEV_ORIGIN;
    this.trustProxy = options.trustProxy ?? process.env.GIRA_HS_TRUST_PROXY === "1";
    this.https = options.https;
    this.managementEnabled = options.managementEnabled ?? true;
    this.webDir = resolveWebDir(options.webDir);
    this.stores = new FileStores(this.dataDir);
    this.bridge = new BridgeManager(this.logger);
    this.app = createApp({
      bridge: this.bridge,
      stores: this.stores,
      webDir: this.webDir,
      bind: this.bind,
      port: this.portWanted,
      mode: this.mode,
      devOrigin: this.devOrigin,
      trustProxy: this.trustProxy,
      setupGate: new SetupGate(),
    });
  }

  get port(): number {
    return this.listeningPort || this.portWanted;
  }

  primary() {
    return this.bridge.primary();
  }

  subscribe(
    listener: (id: string, event: { type: string } & Record<string, unknown>) => void,
  ): () => void {
    this.bridge.on("event", listener);
    return () => this.bridge.off("event", listener);
  }

  async start(): Promise<{ port: number }> {
    if (!isLoopbackBind(this.bind)) {
      this.logger.warn("Binding beyond loopback; session auth is mandatory", { bind: this.bind });
    }
    await this.restoreConnections();
    if (!this.managementEnabled) {
      return { port: 0 };
    }
    const listener = getRequestListener(this.app.fetch);
    this.server = this.https
      ? createHttpsServer({ cert: this.https.cert, key: this.https.key }, listener)
      : createHttpServer(listener);
    this.wss = attachWebSocket({
      server: this.server,
      stores: this.stores,
      bridge: this.bridge,
      allowedOrigins: () =>
        allowedOrigins({
          hostHeader: `${isLoopbackBind(this.bind) ? "127.0.0.1" : this.bind}:${this.port}`,
          port: this.port,
          devOrigin: this.devOrigin,
        }),
    });
    await new Promise<void>((resolve, reject) => {
      this.server?.once("error", reject);
      this.server?.listen(this.portWanted, this.bind, () => resolve());
    });
    const address = this.server.address();
    if (!address || typeof address === "string") {
      throw new Error("Product host failed to bind");
    }
    this.listeningPort = address.port;
    this.logger.info("Gira product host listening", {
      bind: this.bind,
      port: this.listeningPort,
      mode: this.mode,
      dataDir: this.dataDir,
    });
    return { port: this.listeningPort };
  }

  async stop(): Promise<void> {
    await this.bridge.disconnectAll();
    if (this.wss) {
      await new Promise<void>((resolve) => this.wss?.close(() => resolve()));
      this.wss = undefined;
    }
    if (this.server) {
      await new Promise<void>((resolve, reject) => {
        this.server?.close((error) => (error ? reject(error) : resolve()));
      });
      this.server = undefined;
    }
  }

  async restoreConnections(): Promise<void> {
    const config = await this.stores.config.load();
    const primary =
      config.connections.find((item) => item.id === config.primaryId) ?? config.connections[0];
    if (!primary) {
      return;
    }
    try {
      await this.bridge.upsert(await this.stores.toRuntimeConfig(primary), true);
    } catch (error) {
      this.logger.warn("Initial HomeServer connect failed", {
        error: error instanceof Error ? error.message : "unknown",
      });
    }
  }

  async migrateLegacyConnection(input: {
    name?: string;
    host?: string;
    port?: number;
    username?: string;
    password?: string;
    tls?: { fingerprint?: string; fingerprintSha256?: string };
    designId?: string;
  }): Promise<void> {
    if (!input.host || !input.username || !input.password) {
      return;
    }
    const config = await this.stores.config.load();
    if (config.connections.length > 0) {
      return;
    }
    const id = "migrated-homebridge";
    this.logger.info("Migrating legacy Homebridge connection into the shared store", {
      host: input.host,
      username: input.username,
    });
    await this.stores.secrets.save({
      passwords: { [id]: input.password },
      restTokens: {},
      serviceTokens: {},
    });
    await this.stores.config.save({
      ...config,
      connections: [
        {
          id,
          name: input.name ?? "Gira HomeServer",
          host: input.host,
          port: input.port ?? 443,
          username: input.username,
          tls: {
            fingerprintSha256: input.tls?.fingerprintSha256 ?? input.tls?.fingerprint,
          },
          designId: input.designId,
          primary: true,
        },
      ],
      primaryId: id,
    });
  }
}

export function resolveWebDir(explicit?: string): string | undefined {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    explicit,
    process.env.GIRA_HS_WEB_DIR,
    join(here, "web"),
    join(here, "../web"),
    join(here, "../../../apps/web/build"),
    join(process.cwd(), "apps/web/build"),
  ];
  return candidates.find((dir) => dir && existsSync(join(dir, "index.html")));
}
