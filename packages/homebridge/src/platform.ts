import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type {
  API,
  CharacteristicValue,
  DynamicPlatformPlugin,
  Logging,
  PlatformAccessory,
  PlatformConfig,
} from "homebridge";
import {
  EmbeddedBridgeSource,
  mapHomeKitDevice,
  RemoteBridgeSource,
} from "@gira-hs/integration-sdk";
import type { BridgeDevice, BridgeSource, HomeKitMapping } from "@gira-hs/integration-sdk";
import { createLogger } from "@gira-hs/model";
import type { Device } from "@gira-hs/model";
import { GiraProductHost, type InstanceMode } from "@gira-hs/product-host";

export const PLATFORM_NAME = "GiraHomeServer";
export const PLUGIN_NAME = "homebridge-gira-hs";

interface GiraConfig extends PlatformConfig {
  host?: string;
  port?: number;
  username?: string;
  password?: string;
  tls?: { fingerprint?: string };
  designId?: string;
  dataDir?: string;
  /** server: talk to the HomeServer. client: use another Gira Bridge instance. */
  mode?: InstanceMode;
  client?: { url?: string; apiKey?: string };
  /** @deprecated Use mode: "client". */
  connectionMode?: "embedded" | "external";
  /** @deprecated Use client. */
  external?: { url?: string; apiKey?: string };
  management?: {
    enabled?: boolean;
    bind?: string;
    port?: number;
  };
}

/** Resolve mode and server target, accepting the pre-1.0 connectionMode keys. */
export function resolveInstanceConfig(config: GiraConfig): {
  mode: InstanceMode;
  remote: { url?: string; apiKey?: string };
} {
  const mode: InstanceMode =
    config.mode === "client" || config.mode === "server"
      ? config.mode
      : config.connectionMode === "external"
        ? "client"
        : "server";
  const remote = {
    url: config.client?.url || config.external?.url || undefined,
    apiKey: config.client?.apiKey || config.external?.apiKey || undefined,
  };
  return { mode, remote };
}

export class GiraHomeServerPlatform implements DynamicPlatformPlugin {
  private readonly accessories = new Map<string, PlatformAccessory>();
  private host: GiraProductHost | undefined;
  private source: BridgeSource | undefined;
  private unsubscribe: (() => void) | undefined;
  private offRemoteChange: (() => void) | undefined;

  constructor(
    private readonly log: Logging,
    private readonly config: GiraConfig,
    private readonly api: API,
  ) {
    this.api.on("didFinishLaunching", () => {
      void this.start();
    });
    this.api.on("shutdown", () => {
      void this.stop();
    });
  }

  configureAccessory(accessory: PlatformAccessory): void {
    this.accessories.set(accessory.UUID, accessory);
  }

  get mode(): InstanceMode {
    return resolveInstanceConfig(this.config).mode;
  }

  private async start(): Promise<void> {
    const management = this.config.management ?? {};
    const { mode, remote } = resolveInstanceConfig(this.config);
    const version = pluginVersion();
    this.host = new GiraProductHost({
      dataDir: this.config.dataDir ?? join(homedir(), ".homebridge", "gira-hs"),
      // The web UI is the point of the plugin, so it listens on the LAN by default.
      bind: management.bind ?? "0.0.0.0",
      port: management.port ?? 8787,
      distribution: "homebridge",
      instanceMode: mode,
      remote,
      version,
      embeddedIntegrations: [{ id: "homebridge", version }],
      webDir: pluginWebDir(),
      logger: createLogger({ name: "homebridge-gira-hs", level: "info" }),
      managementEnabled: management.enabled !== false,
    });
    if (mode === "server") {
      await this.host.migrateLegacyConnection({
        name: this.config.name,
        host: this.config.host,
        port: this.config.port,
        username: this.config.username,
        password: this.config.password,
        tls: this.config.tls,
        designId: this.config.designId,
      });
      // Subscribe before the host connects so the first scan is not missed.
      this.attachSource(
        new EmbeddedBridgeSource({
          origin: "homebridge",
          getRuntime: () => this.host?.primary(),
          subscribe: (listener) =>
            this.host!.subscribe((_id, event) => listener(event as Parameters<typeof listener>[0])),
        }),
      );
      await this.source?.start();
    }
    try {
      await this.host.start();
    } catch (error) {
      this.log.error(
        "Gira Bridge start failed: %s",
        error instanceof Error ? error.message : error,
      );
    }
    if (mode === "client") {
      await this.useRemote(this.host.instance.target());
      this.offRemoteChange = this.host.instance.onChange((target) => {
        this.log.info("Bridge server changed to %s", target?.url ?? "none");
        void this.useRemote(target);
      });
    }
    await this.syncAccessories().catch((error: unknown) => {
      this.log.warn("Loading devices failed: %s", error instanceof Error ? error.message : error);
    });
    if (management.enabled !== false) {
      this.log.info(
        "Gira Bridge web UI (%s mode): http://%s:%s",
        mode,
        management.bind && management.bind !== "0.0.0.0" ? management.bind : "127.0.0.1",
        this.host.port,
      );
    }
  }

  /** Client mode: (re)connect accessories to the configured bridge server. */
  private async useRemote(target: { url: string; apiKey: string } | undefined): Promise<void> {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    await this.source?.stop();
    this.source = undefined;
    if (!target) {
      this.log.warn("Client mode: no bridge server set. Open the web UI to connect one.");
      return;
    }
    const source = new RemoteBridgeSource({ baseUrl: target.url, apiKey: target.apiKey });
    this.attachSource(source);
    try {
      await source.start();
      await this.syncAccessories();
      this.log.info("Using Gira Bridge server at %s", target.url);
    } catch (error) {
      this.log.error(
        "Bridge server %s is not reachable: %s",
        target.url,
        error instanceof Error ? error.message : error,
      );
    }
  }

  private attachSource(source: BridgeSource): void {
    this.source = source;
    this.unsubscribe = source.subscribe((event) => {
      if (event.type === "ready") {
        void this.syncAccessories().catch(() => undefined);
      }
      if (event.type === "state") {
        this.updateFromState(event.deviceId, event.kind, event.value);
      }
    });
  }

  private async stop(): Promise<void> {
    this.offRemoteChange?.();
    this.unsubscribe?.();
    await this.source?.stop();
    await this.host?.stop();
  }

  get productHost(): GiraProductHost | undefined {
    return this.host;
  }

  private async syncAccessories(): Promise<void> {
    if (!this.source) {
      return;
    }
    const devices = await this.source.getDevices();
    const seen = new Set<string>();
    for (const device of devices) {
      const mapping = mapHomeKitDevice(device);
      if (!mapping) {
        this.log.debug("Skipping unmapped device %s (%s)", device.id, device.semanticType);
        continue;
      }
      const uuid = this.api.hap.uuid.generate(device.id);
      seen.add(uuid);
      let accessory = this.accessories.get(uuid);
      if (!accessory) {
        accessory = new this.api.platformAccessory(device.name, uuid);
        accessory.context.deviceId = device.id;
        this.bindService(accessory, device, mapping);
        this.api.registerPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [accessory]);
        this.accessories.set(uuid, accessory);
      } else {
        accessory.context.deviceId = device.id;
        this.bindService(accessory, device, mapping);
      }
    }
    for (const [uuid, accessory] of this.accessories) {
      if (!seen.has(uuid)) {
        this.api.unregisterPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [accessory]);
        this.accessories.delete(uuid);
      }
    }
  }

  private bindService(
    accessory: PlatformAccessory,
    device: BridgeDevice,
    mapping: HomeKitMapping,
  ): void {
    const hap = this.api.hap;
    const info =
      accessory.getService(hap.Service.AccessoryInformation) ??
      accessory.addService(hap.Service.AccessoryInformation);
    info
      .setCharacteristic(hap.Characteristic.Manufacturer, "Gira")
      .setCharacteristic(hap.Characteristic.Model, device.templateId)
      .setCharacteristic(hap.Characteristic.SerialNumber, device.id);

    const serviceType = hapService(hap, mapping.service);
    const service =
      accessory.getService(serviceType) ?? accessory.addService(serviceType, device.name);
    for (const bind of mapping.characteristics) {
      if (bind.kind && !device.capabilities.some((item) => item.kind === bind.kind && item.ko)) {
        continue;
      }
      const cap = bind.kind
        ? device.capabilities.find((item) => item.kind === bind.kind)
        : undefined;
      const characteristic = service.getCharacteristic(hapCharacteristic(hap, bind.characteristic));
      characteristic.onGet(async () => {
        if (bind.staticValue !== undefined) {
          return bind.staticValue;
        }
        const state = cap ? await this.source?.getState(device.id) : undefined;
        const value = cap ? (state?.values[cap.id] ?? state?.values[cap.kind]) : undefined;
        return bind.fromKo(value);
      });
      if (cap?.writable) {
        characteristic.onSet(async (value: CharacteristicValue) => {
          await this.source?.setCapability(device.id, cap.id, bind.toKo(value as never));
        });
      }
    }
  }

  private updateFromState(deviceId: string, kind: string, value: string | number): void {
    for (const accessory of this.accessories.values()) {
      if (accessory.context.deviceId !== deviceId) continue;
      void this.source?.getDevice(deviceId).then((device) => {
        if (!device) return;
        const mapping = mapHomeKitDevice(device);
        if (!mapping) return;
        const bind = mapping.characteristics.find((item) => item.kind === kind);
        if (!bind) return;
        accessory
          .getService(hapService(this.api.hap, mapping.service))
          ?.updateCharacteristic(
            hapCharacteristic(this.api.hap, bind.characteristic),
            bind.fromKo(value),
          );
      });
    }
  }
}

export function mapDevice(device: Device): HomeKitMapping | undefined {
  return mapHomeKitDevice(device);
}

function hapService(hap: API["hap"], name: string) {
  switch (name) {
    case "Lightbulb":
      return hap.Service.Lightbulb;
    case "WindowCovering":
      return hap.Service.WindowCovering;
    case "Thermostat":
      return hap.Service.Thermostat;
    case "ContactSensor":
      return hap.Service.ContactSensor;
    case "TemperatureSensor":
      return hap.Service.TemperatureSensor;
    default:
      return hap.Service.Switch;
  }
}

function hapCharacteristic(hap: API["hap"], name: string) {
  switch (name) {
    case "Brightness":
      return hap.Characteristic.Brightness;
    case "CurrentPosition":
      return hap.Characteristic.CurrentPosition;
    case "TargetPosition":
      return hap.Characteristic.TargetPosition;
    case "PositionState":
      return hap.Characteristic.PositionState;
    case "CurrentHorizontalTiltAngle":
      return hap.Characteristic.CurrentHorizontalTiltAngle;
    case "TargetHorizontalTiltAngle":
      return hap.Characteristic.TargetHorizontalTiltAngle;
    case "CurrentTemperature":
      return hap.Characteristic.CurrentTemperature;
    case "TargetTemperature":
      return hap.Characteristic.TargetTemperature;
    case "ContactSensorState":
      return hap.Characteristic.ContactSensorState;
    default:
      return hap.Characteristic.On;
  }
}

function pluginWebDir(): string | undefined {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    join(here, "../web"),
    join(here, "web"),
    join(here, "../../../apps/web/build"),
  ];
  return candidates.find((dir) => existsSync(join(dir, "index.html")));
}

function pluginVersion(): string {
  try {
    const here = dirname(fileURLToPath(import.meta.url));
    const pkg = JSON.parse(readFileSync(join(here, "../package.json"), "utf8")) as {
      version?: string;
    };
    return pkg.version ?? "0.1.0";
  } catch {
    return "0.1.0";
  }
}

export function plugin(api: API): void {
  api.registerPlatform(PLATFORM_NAME, GiraHomeServerPlatform);
}

export default plugin;
