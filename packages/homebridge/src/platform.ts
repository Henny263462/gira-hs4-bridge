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
import { createIntegrationContext } from "@gira-hs/integration-sdk";
import { GiraRuntime } from "@gira-hs/runtime";

const PLATFORM_NAME = "GiraHomeServer";
const PLUGIN_NAME = "homebridge-gira-hs";

interface GiraConfig extends PlatformConfig {
  host: string;
  port?: number;
  username: string;
  password: string;
  tls?: { fingerprint?: string };
}

export class GiraHomeServerPlatform implements DynamicPlatformPlugin {
  private readonly accessories = new Map<string, PlatformAccessory>();
  private runtime: GiraRuntime | undefined;

  constructor(
    private readonly log: Logging,
    private readonly config: GiraConfig,
    private readonly api: API,
  ) {
    this.api.on("didFinishLaunching", () => {
      void this.discover();
    });
    this.api.on("shutdown", () => {
      void this.runtime?.disconnect();
    });
  }

  configureAccessory(accessory: PlatformAccessory): void {
    this.accessories.set(accessory.UUID, accessory);
  }

  private async discover(): Promise<void> {
    this.runtime = new GiraRuntime(
      {
        id: "homebridge",
        name: this.config.name ?? "Gira HomeServer",
        host: this.config.host,
        port: this.config.port ?? 443,
        username: this.config.username,
        password: this.config.password,
        tls: { fingerprintSha256: this.config.tls?.fingerprint },
      },
      { logger: createLogger({ name: "homebridge-gira-hs", level: "info" }) },
    );
    const context = createIntegrationContext(
      this.runtime,
      createLogger({ name: "homebridge-gira-hs" }),
    );
    this.runtime.subscribe((event) => {
      if (event.type === "ready") {
        this.syncAccessories();
      }
      if (event.type === "state") {
        this.updateFromState(event.ko, event.value);
      }
    });
    try {
      await this.runtime.connect();
    } catch (error) {
      this.log.error(
        "HomeServer connect failed: %s",
        error instanceof Error ? error.message : error,
      );
    }
    void context;
  }

  private syncAccessories(): void {
    if (!this.runtime) {
      return;
    }
    const seen = new Set<string>();
    for (const device of this.runtime.devices) {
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
        this.api.registerPlatformAccessories(PLUGIN_NAME, PLATFORM_NAME, [accessory]);
        this.accessories.set(uuid, accessory);
      }
      accessory.context.deviceId = device.id;
      this.bindService(accessory, device, mapping);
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
      const cap = device.capabilities.find((item) => item.kind === bind.kind);
      if (!cap) {
        continue;
      }
      const characteristic = service.getCharacteristic(hapCharacteristic(hap, bind.characteristic));
      characteristic.onGet(() => {
        const value = this.runtime?.getKoValue(cap.ko ?? "");
        return bind.fromKo(value);
      });
      if (cap.writable) {
        characteristic.onSet(async (value: CharacteristicValue) => {
          await this.runtime?.setCapability(device.id, cap.id, bind.toKo(value));
        });
      }
    }
  }

  private updateFromState(ko: string, value: string | number): void {
    for (const accessory of this.accessories.values()) {
      const device = this.runtime?.devices.find((item) => item.id === accessory.context.deviceId);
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
    kind: Capability["kind"];
    characteristic: string;
    fromKo: (value: string | number | undefined) => CharacteristicValue;
    toKo: (value: CharacteristicValue) => string | number;
  }>;
}

export function mapDevice(device: Device): HomeKitMapping | undefined {
  const has = (kind: Capability["kind"]): boolean =>
    device.capabilities.some((item) => item.kind === kind);
  if (device.semanticType === "dimmer" && has("on") && has("brightness")) {
    return {
      service: "Lightbulb",
      characteristics: [
        { kind: "on", characteristic: "On", fromKo: truthy, toKo: numeric },
        { kind: "brightness", characteristic: "Brightness", fromKo: numberish, toKo: numeric },
      ],
    };
  }
  if ((device.semanticType === "switch" || device.semanticType === "light") && has("on")) {
    return {
      service: "Switch",
      characteristics: [{ kind: "on", characteristic: "On", fromKo: truthy, toKo: numeric }],
    };
  }
  if ((device.semanticType === "cover" || device.semanticType === "blind") && has("position")) {
    return {
      service: "WindowCovering",
      characteristics: [
        { kind: "position", characteristic: "TargetPosition", fromKo: numberish, toKo: numeric },
        {
          kind: "tilt",
          characteristic: "TargetHorizontalTiltAngle",
          fromKo: numberish,
          toKo: numeric,
        },
      ],
    };
  }
  if (
    device.semanticType === "thermostat" &&
    (has("target_temperature") || has("current_temperature"))
  ) {
    return {
      service: "Thermostat",
      characteristics: [
        {
          kind: "current_temperature",
          characteristic: "CurrentTemperature",
          fromKo: numberish,
          toKo: numeric,
        },
        {
          kind: "target_temperature",
          characteristic: "TargetTemperature",
          fromKo: numberish,
          toKo: numeric,
        },
      ],
    };
  }
  if ((device.semanticType === "window" || device.semanticType === "contact") && has("contact")) {
    return {
      service: "ContactSensor",
      characteristics: [
        { kind: "contact", characteristic: "ContactSensorState", fromKo: truthy, toKo: numeric },
      ],
    };
  }
  if (device.semanticType === "sensor" && has("current_temperature")) {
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
  if (device.semanticType === "binary" && has("binary")) {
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
    case "TargetPosition":
      return hap.Characteristic.TargetPosition;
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

export default function plugin(api: API): void {
  api.registerPlatform(PLATFORM_NAME, GiraHomeServerPlatform);
}

export { PLATFORM_NAME, PLUGIN_NAME };
