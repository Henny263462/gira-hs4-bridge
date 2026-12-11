import type { SemanticType } from "@gira-hs/model";

export interface FloorDto {
  id: string;
  name: string;
}

export interface DeviceCapabilityDto {
  id: string;
  kind: string;
  writable: boolean;
  slot?: string;
  ko?: string;
}

export interface DeviceDto {
  id: string;
  name: string;
  templateId: string;
  semanticType: SemanticType;
  roomIds: string[];
  capabilities: DeviceCapabilityDto[];
  excluded?: boolean;
}

export interface DeviceStateDto {
  deviceId: string;
  values: Record<string, string | number>;
}

export interface RoomDto {
  id: string;
  name: string;
  floorId: string;
}

export interface DatapointDto {
  id: string;
  ko: string;
  slot: string;
  readable: boolean;
  writable: boolean;
  unresolved?: boolean;
}

export interface CapabilityWriteBody {
  value: string | number | boolean;
}
