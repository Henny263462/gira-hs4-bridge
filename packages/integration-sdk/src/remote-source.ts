import { createGiraClient, type GiraClient, type GiraClientOptions } from "@gira-hs/sdk";
import type { SemanticType } from "@gira-hs/model";
import type {
  BridgeDevice,
  BridgeDeviceState,
  BridgeEventListener,
  BridgeRoom,
  BridgeSource,
} from "./bridge-source.ts";

export interface RemoteBridgeSourceOptions extends GiraClientOptions {}

export class RemoteBridgeSource implements BridgeSource {
  private readonly client: GiraClient;
  private unsubscribe: (() => void) | undefined;
  private readonly listeners = new Set<BridgeEventListener>();

  constructor(options: RemoteBridgeSourceOptions) {
    this.client = createGiraClient(options);
  }

  async start(): Promise<void> {
    if (this.unsubscribe) {
      return;
    }
    this.unsubscribe = this.client.events.subscribe((event) => {
      if (event.type === "connection") {
        this.emit({ type: "status", status: event.payload.status });
      }
      if (event.type === "discovery" && event.payload.phase === "ready") {
        this.emit({ type: "ready" });
      }
      if (event.type === "discovery" && event.payload.phase === "error") {
        this.emit({ type: "error", message: event.payload.message ?? "discovery error" });
      }
      if (event.type === "capability") {
        this.emit({
          type: "state",
          deviceId: event.payload.deviceId,
          capabilityId: event.payload.capability,
          kind: event.payload.kind,
          value: event.payload.value,
          source: event.payload.source,
        });
      }
    });
  }

  async stop(): Promise<void> {
    this.unsubscribe?.();
    this.unsubscribe = undefined;
    this.listeners.clear();
  }

  async getDevices(): Promise<BridgeDevice[]> {
    const devices = await this.client.devices.list();
    return devices.map(toBridge);
  }

  async getDevice(id: string): Promise<BridgeDevice | undefined> {
    try {
      return toBridge(await this.client.devices.get(id));
    } catch {
      return undefined;
    }
  }

  async getRooms(): Promise<BridgeRoom[]> {
    return this.client.rooms.list();
  }

  async getState(deviceId: string): Promise<BridgeDeviceState> {
    return this.client.devices.getState(deviceId);
  }

  async setCapability(deviceId: string, capabilityId: string, value: unknown): Promise<void> {
    if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
      throw new Error("Capability value must be string, number, or boolean");
    }
    await this.client.devices.setCapability(deviceId, capabilityId, value);
  }

  subscribe(listener: BridgeEventListener): () => void {
    this.listeners.add(listener);
    void this.start();
    return () => this.listeners.delete(listener);
  }

  private emit(event: Parameters<BridgeEventListener>[0]): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}

function toBridge(device: {
  id: string;
  name: string;
  templateId: string;
  semanticType: SemanticType;
  roomIds: string[];
  capabilities: Array<{ id: string; kind: string; writable: boolean; slot?: string; ko?: string }>;
}): BridgeDevice {
  return device;
}
