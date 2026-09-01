import { mkdir } from "node:fs/promises";
import type { MDNSAdvertiser } from "@homebridge/hap-nodejs";
import {
  Accessory,
  Bridge,
  Characteristic,
  HAPStorage,
  Service,
  uuid,
} from "@homebridge/hap-nodejs";
import { mapHomeKitDevice } from "@gira-hs/integration-sdk";
import type { BridgeDevice, BridgeSource } from "@gira-hs/integration-sdk";
import type { Logger } from "@gira-hs/model";
import { createLogger } from "@gira-hs/model";

export interface HomeKitBridgeConfig {
  enabled: boolean;
  bridgeName: string;
  pin: string;
  port: number;
  advertiser: "ciao" | "bonjour" | "avahi";
  username: string;
}

export interface HomeKitBridgeOptions {
  source: BridgeSource;
  persistDir: string;
  getConfig: () => Promise<HomeKitBridgeConfig>;
  onSetupUri?: (uri: string) => Promise<void>;
  logger?: Logger;
  publish?: boolean;
}

const advertiserMap = {
  ciao: "ciao",
  bonjour: "bonjour-hap",
  avahi: "avahi",
} as const;

export class HomeKitBridge {
  accessoryCount = 0;
  published = false;
  private bridge: Bridge | undefined;
  private unsubscribe: (() => void) | undefined;
  private readonly accessories = new Map<string, Accessory>();
  private readonly logger: Logger;
  private readonly options: HomeKitBridgeOptions;

  constructor(options: HomeKitBridgeOptions) {
    this.options = options;
    this.logger = options.logger ?? createLogger({ name: "gira-hs-homekit" });
  }

  async start(): Promise<void> {
    const config = await this.options.getConfig();
    if (!config.enabled) {
      this.logger.info("Standalone HomeKit bridge disabled");
      return;
    }
    await mkdir(this.options.persistDir, { recursive: true });
    HAPStorage.setCustomStoragePath(this.options.persistDir);
    this.bridge = new Bridge(config.bridgeName, uuid.generate("gira-hs-standalone-bridge"));
    const bridgeInfo =
      this.bridge.getService(Service.AccessoryInformation) ??
      this.bridge.addService(Service.AccessoryInformation);
    bridgeInfo
      .setCharacteristic(Characteristic.Manufacturer, "Gira")
      .setCharacteristic(Characteristic.Model, "HomeServer Bridge")
      .setCharacteristic(Characteristic.SerialNumber, config.username);
    this.unsubscribe = this.options.source.subscribe((event) => {
      if (event.type === "ready") {
        void this.sync();
      }
      if (event.type === "state") {
        this.update(event.deviceId, event.kind, event.value);
      }
    });
    await this.sync();
    if (this.options.publish === false) {
      return;
    }
    await this.bridge.publish({
      username: config.username,
      pincode: config.pin,
      port: config.port,
      category: 2,
      advertiser: (advertiserMap[config.advertiser] ?? "ciao") as MDNSAdvertiser,
    });
    this.published = true;
    const setupUri = this.bridge.setupURI();
    if (setupUri) {
      await this.options.onSetupUri?.(setupUri);
    }
    this.logger.info("Standalone HomeKit bridge published", {
      accessories: this.accessoryCount,
      port: config.port,
    });
  }

  async stop(): Promise<void> {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    if (this.bridge && this.published) {
      await this.bridge.unpublish();
    }
    this.published = false;
    this.bridge = undefined;
    this.accessories.clear();
    this.accessoryCount = 0;
  }

  async sync(): Promise<void> {
    if (!this.bridge) {
      return;
    }
    const devices = await this.options.source.getDevices();
    const seen = new Set<string>();
    for (const device of devices) {
      const mapping = mapHomeKitDevice(device);
      if (!mapping) {
        continue;
      }
      seen.add(device.id);
      const name = device.name.trim() || device.id;
      let accessory = this.accessories.get(device.id);
      if (!accessory) {
        accessory = new Accessory(name, uuid.generate(device.id));
        this.bind(accessory, device, mapping);
        this.bridge.addBridgedAccessory(accessory);
        this.accessories.set(device.id, accessory);
      } else {
        this.bind(accessory, device, mapping);
      }
    }
    for (const [id, accessory] of this.accessories) {
      if (!seen.has(id)) {
        this.bridge.removeBridgedAccessory(accessory);
        this.accessories.delete(id);
      }
    }
    this.accessoryCount = this.accessories.size;
  }

  private bind(
    accessory: Accessory,
    device: BridgeDevice,
    mapping: ReturnType<typeof mapHomeKitDevice>,
  ): void {
    if (!mapping) {
      return;
    }
    const info =
      accessory.getService(Service.AccessoryInformation) ??
      accessory.addService(Service.AccessoryInformation);
    info
      .setCharacteristic(Characteristic.Manufacturer, "Gira")
      .setCharacteristic(Characteristic.Model, device.templateId)
      .setCharacteristic(Characteristic.SerialNumber, device.id);
    const serviceType = hapService(mapping.service);
    const service =
      accessory.getService(serviceType) ??
      accessory.addService(serviceType, device.name.trim() || device.id);
    for (const bind of mapping.characteristics) {
      const cap = bind.kind
        ? device.capabilities.find((item) => item.kind === bind.kind && item.ko)
        : undefined;
      if (bind.kind && !cap) {
        continue;
      }
      const characteristic = service.getCharacteristic(hapCharacteristic(bind.characteristic));
      characteristic.onGet(async () => {
        if (bind.staticValue !== undefined) {
          return bind.staticValue;
        }
        const state = await this.options.source.getState(device.id);
        const value = cap ? (state.values[cap.id] ?? state.values[cap.kind]) : undefined;
        return bind.fromKo(value);
      });
      if (cap?.writable) {
        characteristic.onSet(async (value) => {
          await this.options.source.setCapability(device.id, cap.id, bind.toKo(value as never));
        });
      }
    }
  }

  private update(deviceId: string, kind: string, value: string | number): void {
    const accessory = this.accessories.get(deviceId);
    if (!accessory) {
      return;
    }
    void this.options.source.getDevice(deviceId).then((device) => {
      if (!device) return;
      const mapping = mapHomeKitDevice(device);
      if (!mapping) return;
      const bind = mapping.characteristics.find((item) => item.kind === kind);
      if (!bind) return;
      accessory
        .getService(hapService(mapping.service))
        ?.updateCharacteristic(hapCharacteristic(bind.characteristic), bind.fromKo(value));
    });
  }
}

function hapService(name: string) {
  switch (name) {
    case "Lightbulb":
      return Service.Lightbulb;
    case "WindowCovering":
      return Service.WindowCovering;
    case "Thermostat":
      return Service.Thermostat;
    case "ContactSensor":
      return Service.ContactSensor;
    case "TemperatureSensor":
      return Service.TemperatureSensor;
    default:
      return Service.Switch;
  }
}

function hapCharacteristic(name: string) {
  switch (name) {
    case "Brightness":
      return Characteristic.Brightness;
    case "CurrentPosition":
      return Characteristic.CurrentPosition;
    case "TargetPosition":
      return Characteristic.TargetPosition;
    case "PositionState":
      return Characteristic.PositionState;
    case "CurrentHorizontalTiltAngle":
      return Characteristic.CurrentHorizontalTiltAngle;
    case "TargetHorizontalTiltAngle":
      return Characteristic.TargetHorizontalTiltAngle;
    case "CurrentTemperature":
      return Characteristic.CurrentTemperature;
    case "TargetTemperature":
      return Characteristic.TargetTemperature;
    case "ContactSensorState":
      return Characteristic.ContactSensorState;
    default:
      return Characteristic.On;
  }
}
