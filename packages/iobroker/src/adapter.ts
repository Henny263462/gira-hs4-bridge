import type { BridgeCapability, BridgeDevice, BridgeSource } from "@gira-hs/integration-sdk";
import { createLogger, type Logger } from "@gira-hs/model";
import { GiraProductHost, PlatformBridgeSource, type InstanceMode } from "@gira-hs/product-host";
import { capabilityKey, safeId, stateSpec, type StateSpec, type StateValue } from "./state-spec.ts";

export { safeId, stateSpec } from "./state-spec.ts";

export interface GiraNativeConfig {
  mode?: InstanceMode;
  webPort?: number;
  bind?: string;
  serverUrl?: string;
  serverApiKey?: string;
}

export interface IoBrokerApi {
  readonly namespace: string;
  readonly log: {
    debug(message: string): void;
    info(message: string): void;
    warn(message: string): void;
    error(message: string): void;
  };
  extendObjectAsync(id: string, object: Record<string, unknown>): Promise<unknown>;
  setStateAsync(id: string, state: { val: StateValue; ack: boolean }): Promise<unknown>;
  subscribeStates(pattern: string): void;
  getAdapterObjectsAsync(): Promise<Record<string, { type?: string }>>;
  delObjectAsync(id: string, options?: { recursive?: boolean }): Promise<unknown>;
}

export class GiraIoBrokerAdapter {
  private host: GiraProductHost | undefined;
  private source: BridgeSource | undefined;
  private unsubscribe: (() => void) | undefined;
  private readonly routes = new Map<
    string,
    { deviceId: string; capability: BridgeCapability; spec: StateSpec }
  >();
  private readonly reverse = new Map<string, string>();
  private syncing: Promise<void> | undefined;

  constructor(
    private readonly api: IoBrokerApi,
    private readonly options: {
      config: GiraNativeConfig;
      dataDir: string;
      version?: string;
      webDir?: string;
      logger?: Logger;
    },
  ) {}

  get productHost(): GiraProductHost | undefined {
    return this.host;
  }

  async start(): Promise<void> {
    const config = this.options.config;
    const mode: InstanceMode = config.mode === "client" ? "client" : "server";
    const version = this.options.version ?? "0.1.0";
    this.host = new GiraProductHost({
      dataDir: this.options.dataDir,
      bind: config.bind || "0.0.0.0",
      port: Number(config.webPort) >= 0 ? Number(config.webPort ?? 8787) : 8787,
      distribution: "iobroker",
      instanceMode: mode,
      remote: { url: config.serverUrl || undefined, apiKey: config.serverApiKey || undefined },
      version,
      embeddedIntegrations: [{ id: "iobroker", version }],
      webDir: this.options.webDir,
      logger: this.options.logger ?? createLogger({ name: "iobroker.gira-hs", level: "info" }),
    });
    await this.api.setStateAsync("info.connection", { val: false, ack: true });
    const { port } = await this.host.start();
    await this.api.setStateAsync("info.mode", { val: mode, ack: true });
    await this.api.setStateAsync("info.webUrl", {
      val: `http://${config.bind && config.bind !== "0.0.0.0" ? config.bind : "127.0.0.1"}:${port}`,
      ack: true,
    });
    this.api.log.info(`Gira Bridge web UI (${mode} mode) on port ${port}`);

    const source = new PlatformBridgeSource(this.host, "iobroker");
    this.source = source;
    this.unsubscribe = source.subscribe((event) => {
      if (event.type === "ready") void this.sync();
      if (event.type === "status") {
        void this.api.setStateAsync("info.connection", {
          val: event.status === "ready",
          ack: true,
        });
      }
      if (event.type === "state")
        void this.applyState(event.deviceId, event.capabilityId, event.value);
    });
    await source.start();
    this.api.subscribeStates("devices.*");
    await this.sync();
  }

  async stop(): Promise<void> {
    this.unsubscribe?.();
    await this.source?.stop();
    await this.host?.stop();
    await this.api
      .setStateAsync("info.connection", { val: false, ack: true })
      .catch(() => undefined);
  }

  sync(): Promise<void> {
    this.syncing ??= this.runSync().finally(() => {
      this.syncing = undefined;
    });
    return this.syncing;
  }

  private async runSync(): Promise<void> {
    const source = this.source;
    if (!source) return;
    let devices: BridgeDevice[];
    try {
      devices = await source.getDevices();
    } catch (error) {
      this.api.log.warn(
        `Loading devices failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      await this.api.setStateAsync("info.connection", { val: false, ack: true });
      return;
    }
    const rooms = new Map(
      (await source.getRooms().catch(() => [])).map((room) => [room.id, room.name]),
    );
    const keep = new Set<string>(["devices"]);
    this.routes.clear();
    this.reverse.clear();
    await this.api.extendObjectAsync("devices", {
      type: "folder",
      common: { name: "Devices" },
      native: {},
    });
    for (const device of devices) {
      const specs = device.capabilities
        .map((capability) => ({ capability, spec: stateSpec(device, capability) }))
        .filter((item): item is { capability: BridgeCapability; spec: StateSpec } =>
          Boolean(item.spec),
        );
      if (specs.length === 0) continue;
      const deviceKey = `devices.${safeId(device.id)}`;
      keep.add(deviceKey);
      await this.api.extendObjectAsync(deviceKey, {
        type: "device",
        common: {
          name: device.name,
          desc:
            device.roomIds
              .map((id) => rooms.get(id))
              .filter(Boolean)
              .join(", ") || undefined,
        },
        native: { id: device.id, semanticType: device.semanticType, roomIds: device.roomIds },
      });
      for (const { capability, spec } of specs) {
        const stateId = `${deviceKey}.${capabilityKey(capability, device.capabilities)}`;
        keep.add(stateId);
        this.routes.set(stateId, { deviceId: device.id, capability, spec });
        this.reverse.set(`${device.id}|${capability.id}`, stateId);
        await this.api.extendObjectAsync(stateId, {
          type: "state",
          common: {
            name: spec.name,
            type: spec.type,
            role: spec.role,
            read: spec.read,
            write: spec.write,
            ...(spec.unit ? { unit: spec.unit } : {}),
            ...(spec.min !== undefined ? { min: spec.min, max: spec.max } : {}),
            ...(spec.states ? { states: spec.states } : {}),
          },
          native: { deviceId: device.id, capabilityId: capability.id, kind: capability.kind },
        });
      }
      const state = await source.getState(device.id).catch(() => undefined);
      for (const { capability, spec } of specs) {
        const value = state?.values[capability.id] ?? state?.values[capability.kind];
        if (value !== undefined && spec.read && spec.fromBridge) {
          await this.api.setStateAsync(this.reverse.get(`${device.id}|${capability.id}`)!, {
            val: spec.fromBridge(value),
            ack: true,
          });
        }
      }
    }
    const existing = await this.api.getAdapterObjectsAsync();
    const prefix = `${this.api.namespace}.`;
    for (const fullId of Object.keys(existing)) {
      const id = fullId.startsWith(prefix) ? fullId.slice(prefix.length) : fullId;
      if (id.startsWith("devices.") && !keep.has(id) && id.split(".").length === 2) {
        await this.api.delObjectAsync(id, { recursive: true });
      }
    }
    await this.api.setStateAsync("info.connection", { val: devices.length > 0, ack: true });
    this.api.log.info(
      `Synced ${this.routes.size} states for ${keep.size - 1 - this.routes.size} devices`,
    );
  }

  private async applyState(deviceId: string, capabilityId: string, value: unknown): Promise<void> {
    const stateId = this.reverse.get(`${deviceId}|${capabilityId}`);
    const route = stateId ? this.routes.get(stateId) : undefined;
    if (!stateId || !route?.spec.read || !route.spec.fromBridge) return;
    await this.api.setStateAsync(stateId, { val: route.spec.fromBridge(value), ack: true });
  }

  async onStateChange(
    fullId: string,
    state: { val: StateValue; ack: boolean } | null | undefined,
  ): Promise<void> {
    if (!state || state.ack) return;
    const id = fullId.startsWith(`${this.api.namespace}.`)
      ? fullId.slice(this.api.namespace.length + 1)
      : fullId;
    const route = this.routes.get(id);
    if (!route || !route.spec.write || !this.source) return;
    const value = route.spec.toBridge ? route.spec.toBridge(state.val) : (state.val ?? 0);
    try {
      await this.source.setCapability(route.deviceId, route.capability.id, value);
      if (!route.spec.read) await this.api.setStateAsync(id, { val: state.val, ack: true });
    } catch (error) {
      this.api.log.warn(
        `Write ${id} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
