import { existsSync } from "node:fs";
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
import { createLogger } from "@gira-hs/model";
import type { Capability, Device } from "@gira-hs/model";
import { GiraProductHost } from "@gira-hs/product-host";
import type { GiraRuntime } from "@gira-hs/runtime";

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
  management?: {
    enabled?: boolean;
    bind?: string;
    port?: number;
  };
}

export class GiraHomeServerPlatform implements DynamicPlatformPlugin {
  private readonly accessories = new Map<string, PlatformAccessory>();
  private host: GiraProductHost | undefined;
  private unsubscribe: (() => void) | undefined;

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

  private async start(): Promise<void> {
    const management = this.config.management ?? {};
    const dataDir = this.config.dataDir ?? join(homedir(), ".homebridge", "gira-hs");
    this.host = new GiraProductHost({
      dataDir,
      bind: management.bind ?? "127.0.0.1",
      port: management.port ?? 8787,
      mode: "homebridge",
      webDir: pluginWebDir(),
      logger: createLogger({ name: "homebridge-gira-hs", level: "info" }),
      managementEnabled: management.enabled !== false,
    });
    await this.host.migrateLegacyConnection({
      name: this.config.name,
      host: this.config.host,
      port: this.config.port,
      username: this.config.username,
      password: this.config.password,
      tls: this.config.tls,
      designId: this.config.designId,
    });
    this.unsubscribe = this.host.subscribe((_id, event) => {
      if (event.type === "ready") {
        this.syncAccessories();
      }
      if (event.type === "state" && "ko" in event) {
        this.updateFromState(String(event.ko), event.value as string | number);
      }
    });
    try {
      await this.host.start();
    } catch (error) {
      this.log.error(
        "Product host start failed: %s",
        error instanceof Error ? error.message : error,
      );
    }
    if (this.runtime()?.status === "ready") {
      this.syncAccessories();
    }
    if (management.enabled !== false) {
      this.log.info(
        "Gira management UI: http://%s:%s",
        management.bind ?? "127.0.0.1",
        management.port ?? 8787,
      );
    }
  }

  private async stop(): Promise<void> {
    this.unsubscribe?.();
    await this.host?.stop();
  }

  get productHost(): GiraProductHost | undefined {
    return this.host;
  }

  private runtime(): GiraRuntime | undefined {
    return this.host?.primary();
  }

  private syncAccessories(): void {
    const runtime = this.runtime();
    if (!runtime) {
      return;
    }
    const seen = new Set<string>();
    for (const device of runtime.devices) {
      const mapping = mapDevice(device);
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

  private bindService(accessory: PlatformAccessory, device: Device, mapping: HomeKitMapping): void {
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
      characteristic.onGet(() => {
        if (bind.staticValue !== undefined) {
          return bind.staticValue;
        }
        const value = cap?.ko ? this.runtime()?.getKoValue(cap.ko) : undefined;
        return bind.fromKo(value);
      });
      if (cap?.writable) {
        characteristic.onSet(async (value: CharacteristicValue) => {
          await this.runtime()?.setCapability(device.id, cap.id, bind.toKo(value));
        });
      }
    }
  }

  private updateFromState(ko: string, value: string | number): void {
    for (const accessory of this.accessories.values()) {
      const device = this.runtime()?.devices.find((item) => item.id === accessory.context.deviceId);
      if (!device) continue;
      const cap = device.capabilities.find((item) => item.ko === ko);
      if (!cap) continue;
      const mapping = mapDevice(device);
      if (!mapping) continue;
      const bind = mapping.characteristics.find((item) => item.kind === cap.kind);
      if (!bind) continue;
      accessory
        .getService(hapService(this.api.hap, mapping.service))
        ?.updateCharacteristic(
          hapCharacteristic(this.api.hap, bind.characteristic),
          bind.fromKo(value),
        );
    }
  }
}

interface HomeKitMapping {
  service: string;
  characteristics: Array<{
    kind?: Capability["kind"];
    characteristic: string;
    fromKo: (value: string | number | undefined) => CharacteristicValue;
    toKo: (value: CharacteristicValue) => string | number;
    staticValue?: CharacteristicValue;
  }>;
}

function resolved(device: Device, kind: Capability["kind"]): boolean {
  return device.capabilities.some((item) => item.kind === kind && Boolean(item.ko));
}

export function mapDevice(device: Device): HomeKitMapping | undefined {
  if (
    device.semanticType === "dimmer" &&
    resolved(device, "on") &&
    resolved(device, "brightness")
  ) {
    return {
      service: "Lightbulb",
      characteristics: [
        { kind: "on", characteristic: "On", fromKo: truthy, toKo: numeric },
        { kind: "brightness", characteristic: "Brightness", fromKo: numberish, toKo: numeric },
      ],
    };
  }
  if (device.semanticType === "light" && resolved(device, "on")) {
    return {
      service: "Lightbulb",
      characteristics: [{ kind: "on", characteristic: "On", fromKo: truthy, toKo: numeric }],
    };
  }
  if (device.semanticType === "switch" && resolved(device, "on")) {
    return {
      service: "Switch",
      characteristics: [{ kind: "on", characteristic: "On", fromKo: truthy, toKo: numeric }],
    };
  }
  if (
    (device.semanticType === "cover" || device.semanticType === "blind") &&
    resolved(device, "position")
  ) {
    const characteristics: HomeKitMapping["characteristics"] = [
      { kind: "position", characteristic: "CurrentPosition", fromKo: numberish, toKo: numeric },
      { kind: "position", characteristic: "TargetPosition", fromKo: numberish, toKo: numeric },
      {
        characteristic: "PositionState",
        fromKo: () => 2,
        toKo: numeric,
        staticValue: 2,
      },
    ];
    if (resolved(device, "tilt")) {
      characteristics.push(
        {
          kind: "tilt",
          characteristic: "CurrentHorizontalTiltAngle",
          fromKo: numberish,
          toKo: numeric,
        },
        {
          kind: "tilt",
          characteristic: "TargetHorizontalTiltAngle",
          fromKo: numberish,
          toKo: numeric,
        },
      );
    }
    return { service: "WindowCovering", characteristics };
  }
  if (
    device.semanticType === "thermostat" &&
    (resolved(device, "target_temperature") || resolved(device, "current_temperature"))
  ) {
    const characteristics: HomeKitMapping["characteristics"] = [];
    if (resolved(device, "current_temperature")) {
      characteristics.push({
        kind: "current_temperature",
        characteristic: "CurrentTemperature",
        fromKo: numberish,
        toKo: numeric,
      });
    }
    if (resolved(device, "target_temperature")) {
      characteristics.push({
        kind: "target_temperature",
        characteristic: "TargetTemperature",
        fromKo: numberish,
        toKo: numeric,
      });
    }
    return { service: "Thermostat", characteristics };
  }
  if (
    (device.semanticType === "window" || device.semanticType === "contact") &&
    resolved(device, "contact")
  ) {
    return {
      service: "ContactSensor",
      characteristics: [
        { kind: "contact", characteristic: "ContactSensorState", fromKo: truthy, toKo: numeric },
      ],
    };
  }
  if (device.semanticType === "sensor" && resolved(device, "current_temperature")) {
    return {
      service: "TemperatureSensor",
      characteristics: [
        {
          kind: "current_temperature",
          characteristic: "CurrentTemperature",
          fromKo: numberish,
          toKo: numeric,
        },
      ],
    };
  }
  if (device.semanticType === "binary" && resolved(device, "binary")) {
    return {
      service: "Switch",
      characteristics: [{ kind: "binary", characteristic: "On", fromKo: truthy, toKo: numeric }],
    };
  }
  return undefined;
}

function truthy(value: string | number | undefined): boolean {
  return value === 1 || value === "1" || value === "true";
}

function numberish(value: string | number | undefined): number {
  const numeric = Number(value ?? 0);
  return Number.isFinite(numeric) ? numeric : 0;
}

function numeric(value: CharacteristicValue): number {
  return typeof value === "number" ? value : value ? 1 : 0;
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

export function plugin(api: API): void {
  api.registerPlatform(PLATFORM_NAME, GiraHomeServerPlatform);
}

export default plugin;
