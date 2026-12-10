import type { GiraRuntime, RuntimeEvent } from "@gira-hs/runtime";
import type {
  BridgeDevice,
  BridgeDeviceState,
  BridgeEventListener,
  BridgeRoom,
  BridgeSource,
} from "./bridge-source.ts";
import { toBridgeDevice, toBridgeRoom } from "./bridge-source.ts";

export interface EmbeddedBridgeAccess {
  getRuntime(): GiraRuntime | undefined;
  subscribe(listener: (event: RuntimeEvent) => void): () => void;
  /** Recorded in the activity history as the source of writes, e.g. "homekit". */
  origin?: string;
}

export class EmbeddedBridgeSource implements BridgeSource {
  private readonly listeners = new Set<BridgeEventListener>();
  private unsubscribeRuntime: (() => void) | undefined;

  constructor(private readonly access: EmbeddedBridgeAccess) {}

  async start(): Promise<void> {
    this.unsubscribeRuntime ??= this.access.subscribe((event) => this.forward(event));
  }

  async stop(): Promise<void> {
    this.unsubscribeRuntime?.();
    this.unsubscribeRuntime = undefined;
    this.listeners.clear();
  }

  async getDevices(): Promise<BridgeDevice[]> {
    const runtime = this.access.getRuntime();
    return (runtime?.devices ?? []).map((device) =>
      toBridgeDevice(device, roomIds(runtime, device.id)),
    );
  }

  async getDevice(id: string): Promise<BridgeDevice | undefined> {
    const runtime = this.access.getRuntime();
    const device = runtime?.devices.find((item) => item.id === id);
    return device ? toBridgeDevice(device, roomIds(runtime, device.id)) : undefined;
  }

  async getRooms(): Promise<BridgeRoom[]> {
    return (this.access.getRuntime()?.rooms ?? []).map(toBridgeRoom);
  }

  async getState(deviceId: string): Promise<BridgeDeviceState> {
    const runtime = this.access.getRuntime();
    const device = runtime?.devices.find((item) => item.id === deviceId);
    const values: BridgeDeviceState["values"] = {};
    if (runtime && device) {
      for (const capability of device.capabilities) {
        if (!capability.ko) continue;
        const value = runtime.getKoValue(capability.ko);
        if (value === undefined) continue;
        values[capability.id] = value;
        values[capability.kind] = value;
      }
    }
    return { deviceId, values };
  }

  async setCapability(deviceId: string, capabilityId: string, value: unknown): Promise<void> {
    const runtime = this.access.getRuntime();
    if (!runtime) {
      throw new Error("Runtime is not connected");
    }
    if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
      throw new Error("Capability value must be string, number, or boolean");
    }
    await runtime.setCapability(deviceId, capabilityId, value, { origin: this.access.origin });
  }

  subscribe(listener: BridgeEventListener): () => void {
    this.listeners.add(listener);
    void this.start();
    return () => this.listeners.delete(listener);
  }

  private forward(event: RuntimeEvent): void {
    if (event.type === "ready") {
      this.emit({ type: "ready" });
      return;
    }
    if (event.type === "status") {
      this.emit({ type: "status", status: event.status });
      return;
    }
    if (event.type === "error") {
      this.emit({ type: "error", message: event.message });
      return;
    }
    if (event.type !== "state") {
      return;
    }
    const runtime = this.access.getRuntime();
    for (const device of runtime?.devices ?? []) {
      const capability = device.capabilities.find((item) => item.ko === event.ko);
      if (!capability) continue;
      this.emit({
        type: "state",
        deviceId: device.id,
        capabilityId: capability.id,
        kind: capability.kind,
        value: event.value,
        source: event.source,
      });
    }
  }

  private emit(event: Parameters<BridgeEventListener>[0]): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}

function roomIds(runtime: GiraRuntime | undefined, deviceId: string): string[] {
  return (
    runtime?.project?.placements
      .filter((item) => item.deviceId === deviceId)
      .map((item) => item.roomId) ?? []
  );
}
