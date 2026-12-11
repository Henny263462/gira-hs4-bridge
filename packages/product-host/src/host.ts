import { existsSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import type { IncomingMessage, Server as HttpServer, ServerResponse } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getRequestListener } from "@hono/node-server";
import type { WebSocketServer } from "ws";
import type { HostDistribution, ProductHostMode } from "@gira-hs/api-contract";
import { createLogger } from "@gira-hs/model";
import type { Logger } from "@gira-hs/model";
import { ActivityLog } from "./activity.ts";
import { createApp, SetupGate } from "./app.ts";
import { BridgeManager } from "./bridge.ts";
import {
  IntegrationRegistry,
  type EmbeddedIntegration,
  type IntegrationAdapter,
} from "./integrations/registry.ts";
import { LogBuffer, teeLogger } from "./log-buffer.ts";
import { createMcpHttpHandler } from "./mcp-http.ts";
import { allowedOrigins, isLoopbackBind } from "./origin.ts";
import { migrateStores } from "./persistence/migrate.ts";
import { FileStores } from "./persistence/stores.ts";
import { InstanceControl, type InstanceMode, type RemoteSettings } from "./instance.ts";
import { attachWebSocket } from "./ws.ts";

export type NetworkValueSource = "option" | "env" | "config" | "default";

export interface GiraProductHostOptions {
  dataDir: string;
  bind?: string;
  port?: number;
  logger?: Logger;
  distribution?: HostDistribution;
  /** @deprecated Use distribution. */
  mode?: ProductHostMode;
  version?: string;
  embeddedIntegrations?: EmbeddedIntegration[];
  webDir?: string;
  devOrigin?: string;
  trustProxy?: boolean;
  https?: { cert: string; key: string };
  managementEnabled?: boolean;
  handleMcp?: (request: IncomingMessage, response: ServerResponse) => Promise<void>;
  /**
   * server (default): connects to the HomeServer itself.
   * client: hosts the web UI but forwards the device API to another instance.
   */
  instanceMode?: InstanceMode;
  /** Client mode: server address and API key from the platform config. */
  remote?: RemoteSettings;
}

export class GiraProductHost {
  readonly distribution: HostDistribution;
  readonly version: string;
  /** Address the HTTP server listens on (may change via applyNetwork). */
  bind: string;
  readonly dataDir: string;
  readonly startedAt = new Date();
  readonly stores: FileStores;
  readonly bridge: BridgeManager;
  readonly registry: IntegrationRegistry;
  readonly app: ReturnType<typeof createApp>;
  private readonly logger: Logger;
  /** Recent operational log entries, shown on the diagnostics page. */
  readonly logs = new LogBuffer(300);
  /** 12 h history of state changes, commands and connection events. */
  readonly activity: ActivityLog;
  /** Server or client role and, for clients, the server target. */
  readonly instance: InstanceControl;
  private detachActivity: (() => void) | undefined;
  private portWanted: number;
  private bindSource: NetworkValueSource;
  private portSource: NetworkValueSource;
  private lastNetworkError: string | undefined;
  private readonly webDir?: string;
  private readonly devOrigin?: string;
  private readonly trustProxy: boolean;
  private readonly setupGate = new SetupGate();
  private readonly https?: { cert: string; key: string };
  private readonly managementEnabled: boolean;
  private readonly handleMcp?: GiraProductHostOptions["handleMcp"];
  private readonly adapters = new Map<string, IntegrationAdapter>();
  private server: HttpServer | undefined;
  private wss: WebSocketServer | undefined;
  private listeningPort = 0;

  constructor(options: GiraProductHostOptions) {
    this.distribution = options.distribution ?? options.mode ?? "standalone";
    this.dataDir = options.dataDir;
    this.version = options.version ?? "0.1.0";
    this.bindSource =
      options.bind !== undefined ? "option" : process.env.GIRA_HS_BIND ? "env" : "default";
    this.portSource =
      options.port !== undefined ? "option" : process.env.GIRA_HS_HTTP_PORT ? "env" : "default";
    this.bind = options.bind ?? process.env.GIRA_HS_BIND ?? "127.0.0.1";
    this.portWanted = options.port ?? Number(process.env.GIRA_HS_HTTP_PORT ?? 8787);
    this.logger = teeLogger(
      options.logger ?? createLogger({ name: `gira-hs:${this.distribution}` }),
      this.logs,
    );
    this.devOrigin = options.devOrigin ?? process.env.GIRA_HS_DEV_ORIGIN;
    this.trustProxy = options.trustProxy ?? process.env.GIRA_HS_TRUST_PROXY === "1";
    this.https = options.https;
    this.managementEnabled = options.managementEnabled ?? true;
    this.webDir = resolveWebDir(options.webDir);
    this.stores = new FileStores(this.dataDir);
    this.instance = new InstanceControl(
      options.instanceMode ?? "server",
      this.stores,
      options.remote,
    );
    this.bridge = new BridgeManager(this.logger);
    this.activity = new ActivityLog({ file: join(this.dataDir, "activity.jsonl") });
    this.registry = new IntegrationRegistry(this.distribution, options.embeddedIntegrations ?? []);
    this.handleMcp =
      options.handleMcp ??
      createMcpHttpHandler({
        stores: this.stores,
        version: this.version,
        access: {
          origin: "mcp",
          getRuntime: () => this.primary(),
          subscribe: (listener) =>
            this.subscribe((_id, event) => listener(event as Parameters<typeof listener>[0])),
        },
        diagnostics: () => this.primary()?.diagnostics() ?? { status: "disconnected" },
        integrations: () => this.listIntegrations(),
        rescan: async () => {
          const runtime = this.primary();
          if (!runtime) {
            throw new Error("No HomeServer connected");
          }
          await runtime.rescan();
        },
      });
    this.app = createApp({
      bridge: this.bridge,
      stores: this.stores,
      webDir: this.webDir,
      bind: this.bind,
      port: this.portWanted,
      mode: this.distribution,
      distribution: this.distribution,
      version: this.version,
      registry: this.registry,
      managementEnabled: this.managementEnabled,
      restartIntegration: (id) => this.restartAdapter(id),
      devOrigin: this.devOrigin,
      trustProxy: this.trustProxy,
      setupGate: this.setupGate,
      dataDir: this.dataDir,
      logs: this.logs,
      activity: this.activity,
      instance: this.instance,
      webSocketClients: () => this.wss?.clients.size ?? 0,
      network: {
        active: () => ({ bind: this.bind, port: this.port }),
        sources: () => ({ bind: this.bindSource, port: this.portSource }),
        lastError: () => this.lastNetworkError,
        startedAt: this.startedAt,
        apply: (bind, port) => this.applyNetwork(bind, port),
      },
    });
  }

  /** Print the one-time setup code while no admin exists. */
  private async announceSetupCode(): Promise<void> {
    const users = await this.stores.auth.list().catch(() => []);
    if (users.length > 0) return;
    this.logger.warn(
      `Setup code: ${this.setupGate.code} — enter it when creating the first admin from another device`,
      { setupCode: this.setupGate.code },
    );
  }

  get mode(): HostDistribution {
    return this.distribution;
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

  registerIntegration(adapter: IntegrationAdapter): void {
    this.adapters.set(adapter.id, adapter);
    this.registry.register({
      id: adapter.id,
      name: adapter.name,
      connection: adapter.connection ?? "embedded",
      status: "active",
      version: adapter.version,
    });
  }

  unregisterIntegration(id: string): void {
    this.adapters.delete(id);
    this.registry.unregister(id);
  }

  listIntegrations() {
    return this.registry.list();
  }

  async start(): Promise<{ port: number }> {
    await migrateStores(this.stores);
    const config = await this.stores.config.load();
    if (this.bindSource === "default" && config.bind) {
      this.bind = config.bind;
      this.bindSource = "config";
    }
    if (this.portSource === "default" && config.port) {
      this.portWanted = config.port;
      this.portSource = "config";
    }
    if (!isLoopbackBind(this.bind)) {
      this.logger.warn("Binding beyond loopback; session auth is mandatory", { bind: this.bind });
    }
    if (this.instance.mode === "client") {
      const target = await this.instance.load().catch((error: unknown) => {
        this.logger.warn("Invalid bridge server address", {
          error: error instanceof Error ? error.message : "unknown",
        });
        return undefined;
      });
      this.logger.info("Running in client mode", { server: target?.url ?? "not configured" });
    } else {
      this.bridge.setExcluded(config.excludedDevices ?? []);
      await this.activity.load().catch(() => undefined);
      this.detachActivity ??= this.activity.attach(this.bridge);
      await this.restoreConnections();
    }
    if (!this.managementEnabled) {
      await this.startAdapters();
      return { port: 0 };
    }
    await this.listen(this.bind, this.portWanted);
    await this.announceSetupCode();
    await this.startAdapters();
    return { port: this.listeningPort };
  }

  /**
   * Moves the management server to a new address without restarting the process.
   * Rolls back to the previous address if the new one cannot be bound.
   */
  async applyNetwork(bind: string, port: number): Promise<void> {
    if (!this.server) {
      throw new Error("Management server is not running");
    }
    const previous = { bind: this.bind, port: this.listeningPort };
    await this.closeListener();
    try {
      await this.listen(bind, port);
      this.lastNetworkError = undefined;
    } catch (error) {
      this.lastNetworkError = error instanceof Error ? error.message : "bind failed";
      this.logger.warn("Applying network settings failed, rolling back", {
        bind,
        port,
        error: this.lastNetworkError,
      });
      await this.listen(previous.bind, previous.port);
      throw error;
    }
  }

  private async listen(bind: string, port: number): Promise<void> {
    const listener = getRequestListener(this.app.fetch);
    const handler = (request: IncomingMessage, response: ServerResponse): void => {
      const path = (request.url ?? "").split("?")[0];
      if (path === "/mcp" && this.handleMcp) {
        void this.serveMcp(request, response);
        return;
      }
      void listener(request, response);
    };
    const server = this.https
      ? createHttpsServer({ cert: this.https.cert, key: this.https.key }, handler)
      : createHttpServer(handler);
    const wss = attachWebSocket({
      server,
      stores: this.stores,
      bridge: this.bridge,
      activity: this.activity,
      instance: this.instance,
      // Same rule as the HTTP Origin check: the browser's Origin must match the
      // Host it used, so LAN clients work when bound to 0.0.0.0.
      allowedOrigins: (requestHost?: string) =>
        allowedOrigins({
          hostHeader:
            requestHost ?? `${isLoopbackBind(this.bind) ? "127.0.0.1" : this.bind}:${this.port}`,
          port: this.port,
          devOrigin: this.devOrigin,
        }),
    });
    try {
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, bind, () => {
          server.off("error", reject);
          resolve();
        });
      });
    } catch (error) {
      wss.close();
      throw error;
    }
    const address = server.address();
    if (!address || typeof address === "string") {
      throw new Error("Product host failed to bind");
    }
    this.server = server;
    this.wss = wss;
    this.bind = bind;
    this.listeningPort = address.port;
    this.logger.info("Gira product host listening", {
      bind,
      port: this.listeningPort,
      distribution: this.distribution,
      dataDir: this.dataDir,
    });
  }

  private async closeListener(): Promise<void> {
    const wss = this.wss;
    const server = this.server;
    this.wss = undefined;
    this.server = undefined;
    if (wss) {
      for (const client of wss.clients) {
        client.terminate();
      }
      await new Promise<void>((resolve) => wss.close(() => resolve()));
    }
    if (server) {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }

  private async serveMcp(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const config = await this.stores.config.load();
    if (this.instance.mode === "client") {
      response.writeHead(503, { "Content-Type": "application/json" });
      response.end(
        JSON.stringify({
          error: {
            code: "McpDisabled",
            message: "MCP is served by the bridge server, not by a client instance",
          },
        }),
      );
      return;
    }
    if (config.mcp?.enabled === false) {
      response.writeHead(503, { "Content-Type": "application/json" });
      response.end(
        JSON.stringify({ error: { code: "McpDisabled", message: "MCP is disabled in settings" } }),
      );
      return;
    }
    await this.handleMcp?.(request, response);
  }

  async stop(): Promise<void> {
    for (const adapter of [...this.adapters.values()].reverse()) {
      try {
        await adapter.stop();
      } catch (error) {
        this.logger.warn("Integration stop failed", {
          id: adapter.id,
          error: error instanceof Error ? error.message : "unknown",
        });
      }
    }
    await this.bridge.disconnectAll();
    this.detachActivity?.();
    this.detachActivity = undefined;
    await this.activity.close();
    await this.closeListener();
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
    await migrateStores(this.stores);
    const config = await this.stores.config.load();
    if (config.connections.length > 0) {
      return;
    }
    const id = "migrated-homebridge";
    this.logger.info("Migrating legacy Homebridge connection into the shared store", {
      host: input.host,
      username: input.username,
    });
    const secrets = await this.stores.secrets.load();
    await this.stores.secrets.save({
      ...secrets,
      passwords: { ...secrets.passwords, [id]: input.password },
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

  private async startAdapters(): Promise<void> {
    for (const adapter of this.adapters.values()) {
      try {
        await adapter.start();
      } catch (error) {
        this.logger.warn("Integration start failed", {
          id: adapter.id,
          error: error instanceof Error ? error.message : "unknown",
        });
      }
    }
  }

  private async restartAdapter(id: string): Promise<void> {
    const adapter = this.adapters.get(id);
    if (!adapter) {
      return;
    }
    await adapter.stop();
    await adapter.start();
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
