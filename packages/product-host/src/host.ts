import type { Server as HttpServer } from "node:http";
import { join } from "node:path";
import type { WebSocketServer } from "ws";
import type { HostDistribution } from "@gira-hs/api-contract";
import { createLogger } from "@gira-hs/model";
import type { Logger } from "@gira-hs/model";
import { ActivityLog } from "./activity.ts";
import { createApp, SetupGate } from "./app.ts";
import { BridgeManager } from "./bridge.ts";
import { restartAdapter, startAdapters, stopAdapters } from "./host-adapters.ts";
import {
  migrateLegacyConnection,
  restorePrimaryConnection,
  type LegacyConnectionInput,
} from "./host-connections.ts";
import { createDefaultMcpHandler, createMcpRoute } from "./host-mcp.ts";
import {
  resolveNetworkDefaults,
  type GiraProductHostOptions,
  type NetworkValueSource,
} from "./host-options.ts";
import { closeHostListener, openHostListener } from "./host-server.ts";
import { announceSetupCode } from "./host-setup-code.ts";
import { IntegrationRegistry, type IntegrationAdapter } from "./integrations/registry.ts";
import { LogBuffer, teeLogger } from "./log-buffer.ts";
import { allowedOrigins, isLoopbackBind } from "./origin.ts";
import { migrateStores } from "./persistence/migrate.ts";
import { FileStores } from "./persistence/stores.ts";
import { InstanceControl } from "./instance.ts";
import { resolveWebDir } from "./web-dir.ts";

export type { GiraProductHostOptions, NetworkValueSource } from "./host-options.ts";
export { resolveWebDir } from "./web-dir.ts";

export class GiraProductHost {
  readonly distribution: HostDistribution;
  readonly version: string;
  bind: string;
  readonly dataDir: string;
  readonly startedAt = new Date();
  readonly stores: FileStores;
  readonly bridge: BridgeManager;
  readonly registry: IntegrationRegistry;
  readonly app: ReturnType<typeof createApp>;
  private readonly logger: Logger;
  readonly logs = new LogBuffer(300);
  readonly activity: ActivityLog;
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
    const network = resolveNetworkDefaults(options);
    this.bindSource = network.bindSource;
    this.portSource = network.portSource;
    this.bind = network.bind;
    this.portWanted = network.port;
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
      createDefaultMcpHandler({
        stores: this.stores,
        version: this.version,
        primary: () => this.primary(),
        subscribe: (listener) => this.subscribe(listener),
        integrations: () => this.listIntegrations(),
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
      restartIntegration: (id) => restartAdapter(this.adapters, id),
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
      await startAdapters(this.adapters, this.logger);
      return { port: 0 };
    }
    await this.listen(this.bind, this.portWanted);
    await announceSetupCode(this.stores, this.setupGate, this.logger);
    await startAdapters(this.adapters, this.logger);
    return { port: this.listeningPort };
  }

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
    const opened = await openHostListener({
      fetch: this.app.fetch,
      https: this.https,
      serveMcp: createMcpRoute({
        stores: this.stores,
        instance: this.instance,
        handleMcp: this.handleMcp,
      }),
      websocket: {
        stores: this.stores,
        bridge: this.bridge,
        activity: this.activity,
        instance: this.instance,
        allowedOrigins: (requestHost?: string) =>
          allowedOrigins({
            hostHeader:
              requestHost ?? `${isLoopbackBind(this.bind) ? "127.0.0.1" : this.bind}:${this.port}`,
            port: this.port,
            devOrigin: this.devOrigin,
          }),
      },
      bind,
      port,
    });
    this.server = opened.server;
    this.wss = opened.wss;
    this.bind = bind;
    this.listeningPort = opened.port;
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
    await closeHostListener(wss, server);
  }

  async stop(): Promise<void> {
    await stopAdapters(this.adapters, this.logger);
    await this.bridge.disconnectAll();
    this.detachActivity?.();
    this.detachActivity = undefined;
    await this.activity.close();
    await this.closeListener();
  }

  async restoreConnections(): Promise<void> {
    await restorePrimaryConnection(this.stores, this.bridge, this.logger);
  }

  async migrateLegacyConnection(input: LegacyConnectionInput): Promise<void> {
    await migrateLegacyConnection(this.stores, this.logger, input);
  }
}
