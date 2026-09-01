import type { Device, KoValue, Logger, Project, Room } from "@gira-hs/model";
import type { GiraRuntime, RuntimeEvent } from "@gira-hs/runtime";

export interface IntegrationContext {
  runtime: GiraRuntime;
  logger: Logger;
  getDevice(id: string): Device | undefined;
  getDevices(): Device[];
  getRooms(): Room[];
  getProject(): Project | undefined;
  getState(deviceId: string): Record<string, KoValue>;
  setCapability(
    deviceId: string,
    capabilityId: string,
    value: string | number | boolean,
  ): Promise<void>;
  subscribeDevice(deviceId: string, listener: (ko: string, value: KoValue) => void): () => void;
  subscribeCapability(
    deviceId: string,
    capabilityId: string,
    listener: (value: KoValue) => void,
  ): () => void;
}

export interface GiraIntegration {
  id: string;
  name: string;
  start(context: IntegrationContext): Promise<void>;
  stop(): Promise<void>;
}

export function createIntegrationContext(runtime: GiraRuntime, logger: Logger): IntegrationContext {
  return {
    runtime,
    logger,
    getDevice: (id) => runtime.devices.find((device) => device.id === id),
    getDevices: () => runtime.devices,
    getRooms: () => runtime.rooms,
    getProject: () => runtime.project,
    getState: (deviceId) => runtime.getState(deviceId),
    setCapability: (deviceId, capabilityId, value) =>
      runtime.setCapability(deviceId, capabilityId, value),
    subscribeDevice(deviceId, listener) {
      return runtime.subscribe((event: RuntimeEvent) => {
        if (event.type !== "state") {
          return;
        }
        const device = runtime.devices.find((item) => item.id === deviceId);
        if (!device?.datapointIds.includes(`hs:ko:${event.ko}`)) {
          return;
        }
        listener(event.ko, event.value);
      });
    },
    subscribeCapability(deviceId, capabilityId, listener) {
      const device = runtime.devices.find((item) => item.id === deviceId);
      const capability = device?.capabilities.find(
        (item) => item.id === capabilityId || item.kind === capabilityId,
      );
      if (!capability?.ko) {
        return () => {};
      }
      return runtime.subscribe((event: RuntimeEvent) => {
        if (event.type === "state" && event.ko === capability.ko) {
          listener(event.value);
        }
      });
    },
  };
}
