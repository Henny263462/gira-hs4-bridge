import type { ConnectionStatus, DesignSource, Diagnostics, SemanticType } from "@gira-hs/model";
import { API_PREFIX, API_VERSION, MCP_HTTP_PATH } from "./constants.ts";

export { API_PREFIX, API_VERSION, MCP_HTTP_PATH };

export type HostDistribution = "standalone" | "homebridge" | "home-assistant" | "iobroker";

/** @deprecated Use HostDistribution. Kept as a compatible alias. */
export type ProductHostMode = HostDistribution;

export type IntegrationConnection = "embedded" | "api" | "none";

export type IntegrationLifecycle = "active" | "inactive" | "available" | "coming_soon";

export type AuthRole = "admin";

export type ApiKeyScope =
  | "devices:read"
  | "devices:write"
  | "rooms:read"
  | "diagnostics:read"
  | "integrations:read"
  | "admin"
  | "mcp"
  | "mcp:read"
  | "mcp:write";

export const API_KEY_SCOPES: readonly ApiKeyScope[] = [
  "devices:read",
  "devices:write",
  "rooms:read",
  "diagnostics:read",
  "integrations:read",
  "admin",
  "mcp",
  "mcp:read",
  "mcp:write",
] as const;

export const API_KEY_PRESETS = {
  "read-only": {
    id: "read-only",
    name: "Read Only",
    scopes: ["devices:read", "rooms:read", "diagnostics:read", "integrations:read"],
  },
  automation: {
    id: "automation",
    name: "Home Automation",
    scopes: [
      "devices:read",
      "devices:write",
      "rooms:read",
      "diagnostics:read",
      "integrations:read",
    ],
  },
  "full-access": {
    id: "full-access",
    name: "Full Access",
    scopes: ["admin"],
  },
  mcp: {
    id: "mcp",
    name: "MCP",
    scopes: [
      "mcp",
      "mcp:read",
      "mcp:write",
      "devices:read",
      "devices:write",
      "rooms:read",
      "diagnostics:read",
      "integrations:read",
    ],
  },
  custom: {
    id: "custom",
    name: "Custom",
    scopes: [],
  },
} as const satisfies Record<string, { id: string; name: string; scopes: ApiKeyScope[] }>;

export type ApiKeyPresetId = keyof typeof API_KEY_PRESETS;

export interface AuthStatusResponse {
  setupRequired: boolean;
  authenticated: boolean;
  username?: string;
  role?: AuthRole;
  distribution: HostDistribution;
  /** @deprecated Alias of distribution. */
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

export interface HostCapabilities {
  api: boolean;
  websocket: boolean;
  mcp: boolean;
  apiKeys: boolean;
  homekit: boolean;
}

export interface IntegrationStatus {
  id: string;
  name: string;
  connection: IntegrationConnection;
  status: IntegrationLifecycle;
  version?: string;
  detail: string;
}

export interface HostResponse {
  distribution: HostDistribution;
  version: string;
  managementEnabled: boolean;
  integrations: IntegrationStatus[];
  capabilities: HostCapabilities;
}

export interface StatusResponse {
  status: ConnectionStatus;
  apiVersion: typeof API_VERSION;
  primaryConnectionId?: string;
  distribution: HostDistribution;
  /** @deprecated Alias of distribution. */
  hostMode: ProductHostMode;
}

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
  | {
      type: "capability";
      payload: {
        deviceId: string;
        capability: string;
        kind: string;
        value: string | number;
        source: "scan" | "live";
      };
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
    }
  | { type: "host"; payload: { distribution: HostDistribution; version: string } }
  | {
      type: "integration";
      payload: {
        id: string;
        status: IntegrationLifecycle;
        connection: IntegrationConnection;
      };
    }
  | { type: "api-key"; payload: { action: "created" | "revoked" | "updated"; id: string } };

export interface CapabilityWriteBody {
  value: string | number | boolean;
}

export interface IntegrationDto extends IntegrationStatus {}

export interface IntegrationsResponse {
  distribution: HostDistribution;
  /** @deprecated Alias of distribution. */
  hostMode: ProductHostMode;
  embeddedServer: boolean;
  items: IntegrationStatus[];
}

export interface ApiKeyMetadata {
  id: string;
  name: string;
  scopes: ApiKeyScope[];
  createdAt: string;
  lastUsedAt?: string;
  prefix: string;
}

export type ApiKeyResponse = ApiKeyMetadata;

export interface ApiKeyCreateBody {
  name: string;
  scopes: ApiKeyScope[];
  preset?: ApiKeyPresetId;
}

export interface ApiKeyCreateResponse extends ApiKeyMetadata {
  token: string;
}

export interface ApiKeyPatchBody {
  name?: string;
  scopes?: ApiKeyScope[];
}

export interface ApiKeyListResponse {
  items: ApiKeyMetadata[];
}

export interface McpStatusResponse {
  enabled: boolean;
  httpPath: typeof MCP_HTTP_PATH;
  httpUrl?: string;
  tools: string[];
  resources: string[];
  authentication: "api-key";
  stdio: {
    command: string;
    packageName: string;
  };
}

export interface SdkInfoResponse {
  packageName: string;
  install: string;
  example: string;
  documentationUrl: string;
}

export interface HomeKitAdvertiser {
  id: "ciao" | "bonjour" | "avahi";
  name: string;
}

export interface HomeKitStatusResponse {
  available: boolean;
  enabled: boolean;
  bridgeName: string;
  port: number;
  advertiser: HomeKitAdvertiser["id"];
  accessoryCount: number;
  status: "active" | "inactive";
  pinConfigured: boolean;
  pin?: string;
  setupUri?: string;
}

export interface HomeKitUpdateBody {
  enabled?: boolean;
  bridgeName?: string;
  pin?: string;
  port?: number;
  advertiser?: HomeKitAdvertiser["id"];
}

export type { Diagnostics };
export { OPENAPI_DOCUMENT } from "./openapi.ts";
