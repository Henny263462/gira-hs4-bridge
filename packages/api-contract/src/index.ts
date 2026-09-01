import type { ConnectionStatus, DesignSource, Diagnostics, SemanticType } from "@gira-hs/model";

export const API_VERSION = "v1";
export const API_PREFIX = "/api/v1";

export type ProductHostMode = "standalone" | "homebridge" | "home-assistant" | "iobroker";

export type AuthRole = "admin";

export interface AuthStatusResponse {
  setupRequired: boolean;
  authenticated: boolean;
  username?: string;
  role?: AuthRole;
  hostMode: ProductHostMode;
}

export interface LoginBody {
  username: string;
  password: string;
}

export interface SetupBody {
  username: string;
  password: string;
  passwordConfirm: string;
}

export interface ChangePasswordBody {
  currentPassword: string;
  newPassword: string;
}

export interface StatusResponse {
  status: ConnectionStatus;
  apiVersion: typeof API_VERSION;
  primaryConnectionId?: string;
  hostMode: ProductHostMode;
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

export interface ConnectionDto {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  tls: { fingerprintSha256?: string; useSystemCa?: boolean };
  rest?: { enabled: boolean; clientId?: string };
  primary?: boolean;
  designId?: string;
}

export interface ConnectionWriteBody {
  id?: string;
  name: string;
  host: string;
  port?: number;
  username: string;
  password: string;
  tls?: { fingerprintSha256?: string; caPem?: string; useSystemCa?: boolean };
  rest?: { enabled: boolean; clientId?: string };
  primary?: boolean;
  designId?: string;
}

export interface ConnectionTestResponse {
  ok: true;
  status: ConnectionStatus;
  designId?: string;
  designSource?: DesignSource;
  projectId?: string;
  deviceCount: number;
  roomCount: number;
}

export interface TlsProbeBody {
  host: string;
  port?: number;
}

export interface TlsProbeResponse {
  fingerprintSha256: string;
  subject: string;
  issuer: string;
  validFrom: string;
  validTo: string;
  authorized: boolean;
}

export type WsEvent =
  | { type: "connection"; payload: { status: ConnectionStatus; connectionId?: string } }
  | {
      type: "state";
      payload: { ko: string; value: string | number; source: "scan" | "live"; generation?: number };
    }
  | { type: "device"; payload: { id: string; name: string; semanticType: SemanticType } }
  | { type: "project"; payload: { projectId: string } }
  | {
      type: "discovery";
      payload: { phase: "scanning" | "ready" | "error"; message?: string };
    }
  | {
      type: "diagnostics";
      payload: {
        status: ConnectionStatus;
        designId?: string;
        designSource?: DesignSource;
        projectId?: string;
      };
    };

export interface CapabilityWriteBody {
  value: string | number | boolean;
}

export interface IntegrationDto {
  id: "homebridge" | "home-assistant" | "iobroker" | "standalone";
  name: string;
  status: "active" | "available" | "coming_soon";
  detail: string;
}

export interface IntegrationsResponse {
  hostMode: ProductHostMode;
  embeddedServer: boolean;
  items: IntegrationDto[];
}

export type { Diagnostics };
