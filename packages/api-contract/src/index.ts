import type { ConnectionStatus, Diagnostics, SemanticType } from "@gira-hs/model";

export const API_VERSION = "v1";
export const API_PREFIX = "/api/v1";

export interface StatusResponse {
  status: ConnectionStatus;
  apiVersion: typeof API_VERSION;
  primaryConnectionId?: string;
}

export interface DeviceDto {
  id: string;
  name: string;
  templateId: string;
  semanticType: SemanticType;
  roomIds: string[];
  capabilities: Array<{
    id: string;
    kind: string;
    writable: boolean;
    ko?: string;
  }>;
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

export interface WsEvent {
  type: "connection" | "state" | "device" | "project" | "discovery";
  payload: Record<string, unknown>;
}

export interface CapabilityWriteBody {
  value: string | number | boolean;
}

export type { Diagnostics };
