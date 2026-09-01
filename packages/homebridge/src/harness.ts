import { EventEmitter } from "node:events";
import { createHash } from "node:crypto";
import type { API, Logging, PlatformAccessory, PlatformConfig } from "homebridge";

class FakeCharacteristic {
  value: unknown;
  private getter?: () => unknown;
  private setter?: (value: unknown) => Promise<void> | void;

  onGet(fn: () => unknown): this {
    this.getter = fn;
    return this;
  }

  onSet(fn: (value: unknown) => Promise<void> | void): this {
    this.setter = fn;
    return this;
  }

  async read(): Promise<unknown> {
    return this.getter ? this.getter() : this.value;
  }

  async write(value: unknown): Promise<void> {
    await this.setter?.(value);
    this.value = value;
  }

  setCharacteristic(): this {
    return this;
  }
}

class FakeService {
  readonly characteristics = new Map<unknown, FakeCharacteristic>();
  constructor(readonly type: unknown) {}
  getCharacteristic(type: unknown): FakeCharacteristic {
    const existing = this.characteristics.get(type);
    if (existing) {
      return existing;
    }
    const created = new FakeCharacteristic();
    this.characteristics.set(type, created);
    return created;
  }
  setCharacteristic(): this {
    return this;
  }
  updateCharacteristic(type: unknown, value: unknown): this {
    this.getCharacteristic(type).value = value;
    return this;
  }
}

class FakeAccessory {
  UUID: string;
  displayName: string;
  context: Record<string, unknown> = {};
  readonly services: FakeService[] = [];
  constructor(name: string, uuid: string) {
    this.displayName = name;
    this.UUID = uuid;
    this.services.push(new FakeService("AccessoryInformation"));
  }
  getService(type: unknown): FakeService | undefined {
    return this.services.find((service) => service.type === type);
  }
  addService(type: unknown, _name?: string): FakeService {
    const service = new FakeService(type);
    this.services.push(service);
    return service;
  }
}

export function createHomebridgeHarness() {
  const events = new EventEmitter();
  const registered: FakeAccessory[] = [];
  const unregistered: FakeAccessory[] = [];
  const hap = {
    uuid: {
      generate: (value: string) => createHash("sha1").update(value).digest("hex"),
    },
    Service: {
      AccessoryInformation: "AccessoryInformation",
      Lightbulb: "Lightbulb",
      Switch: "Switch",
      WindowCovering: "WindowCovering",
      Thermostat: "Thermostat",
      ContactSensor: "ContactSensor",
      TemperatureSensor: "TemperatureSensor",
    },
    Characteristic: {
      Manufacturer: "Manufacturer",
      Model: "Model",
      SerialNumber: "SerialNumber",
      On: "On",
      Brightness: "Brightness",
      CurrentPosition: "CurrentPosition",
      TargetPosition: "TargetPosition",
      PositionState: "PositionState",
      CurrentHorizontalTiltAngle: "CurrentHorizontalTiltAngle",
      TargetHorizontalTiltAngle: "TargetHorizontalTiltAngle",
      CurrentTemperature: "CurrentTemperature",
      TargetTemperature: "TargetTemperature",
      ContactSensorState: "ContactSensorState",
    },
  };
  const api = {
    hap,
    user: { storagePath: () => "/tmp" },
    on: (event: string, listener: () => void) => {
      events.on(event, listener);
      return api;
    },
    emit: (event: string) => events.emit(event),
    registerPlatformAccessories: (
      _plugin: string,
      _platform: string,
      accessories: FakeAccessory[],
    ) => {
      registered.push(...accessories);
    },
    unregisterPlatformAccessories: (
      _plugin: string,
      _platform: string,
      accessories: FakeAccessory[],
    ) => {
      unregistered.push(...accessories);
    },
    platformAccessory: FakeAccessory,
    registerPlatform() {},
  } as unknown as API & { emit: (event: string) => boolean };
  const log = {
    info() {},
    warn() {},
    error() {},
    debug() {},
  } as unknown as Logging;
  return {
    api,
    log,
    registered,
    unregistered,
    hap,
    launch: () => api.emit("didFinishLaunching"),
    shutdown: () => api.emit("shutdown"),
  };
}

export type { PlatformAccessory, PlatformConfig };
