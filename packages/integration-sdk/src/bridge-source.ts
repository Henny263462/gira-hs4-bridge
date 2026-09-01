import type { ConnectionStatus, Device, KoValue, Room, SemanticType } from "@gira-hs/model";

export interface BridgeCapability {
  id: string;
  kind: string;
  writable: boolean;
  slot?: string;
  ko?: string;
}

export interface BridgeDevice {
  id: string;
  name: string;
  templateId: string;
  semanticType: SemanticType;
  roomIds: string[];
  capabilities: BridgeCapability[];
}

export interface BridgeRoom {
  id: string;
  name: string;
  floorId: string;
}

export interface BridgeDeviceState {
  deviceId: string;
  values: Record<string, KoValue>;
}

export type BridgeEvent =
  | { type: "ready" }
  | { type: "status"; status: ConnectionStatus }
  | {
      type: "state";
      deviceId: string;
      capabilityId: string;
      kind: string;
      value: KoValue;
      source: "scan" | "live";
    }
  | { type: "error"; message: string };

export type BridgeEventListener = (event: BridgeEvent) => void;

export interface BridgeSource {
  start(): Promise<void>;
  stop(): Promise<void>;
  getDevices(): Promise<BridgeDevice[]>;
  getDevice(id: string): Promise<BridgeDevice | undefined>;
  getRooms(): Promise<BridgeRoom[]>;
  getState(deviceId: string): Promise<BridgeDeviceState>;
  setCapability(deviceId: string, capabilityId: string, value: unknown): Promise<void>;
  subscribe(listener: BridgeEventListener): () => void;
}

export function toBridgeDevice(device: Device, roomIds: string[] = []): BridgeDevice {
  return {
    id: device.id,
    name: device.name,
    templateId: device.templateId,
    semanticType: device.semanticType,
    roomIds,
    capabilities: device.capabilities.map((capability) => ({
      id: capability.id,
      kind: capability.kind,
      writable: capability.writable,
      slot: capability.slot,
      ko: capability.ko,
    })),
  };
}

export function toBridgeRoom(room: Room): BridgeRoom {
  return { id: room.id, name: room.name, floorId: room.floorId };
}
