import type { ConnectionStatus, DesignSource, Diagnostics, SemanticType } from "@gira-hs/model";
import { API_PREFIX, API_VERSION, MCP_HTTP_PATH } from "./constants.ts";

export { API_PREFIX, API_VERSION, MCP_HTTP_PATH };

export type HostDistribution = "standalone" | "homebridge" | "home-assistant" | "iobroker";

/** @deprecated Use HostDistribution. Kept as a compatible alias. */
export type ProductHostMode = HostDistribution;

/**
 * server: owns the HomeServer connection. client: hosts its own web UI and
 * forwards the device API to another bridge instance.
 */
export type InstanceMode = "server" | "client";

export interface InstanceRemoteInfo {
  ok: boolean;
  distribution?: string;
  version?: string;
  deviceCount?: number;
  status?: string;
  admin?: boolean;
  error?: string;
}

export interface InstanceResponse {
  mode: InstanceMode;
  distribution: HostDistribution;
  /** Server address (client mode). */
  remoteUrl?: string;
  apiKeyConfigured: boolean;
  /** platform: set in the Homebridge/Home Assistant/ioBroker config, read-only here. */
  source: "platform" | "config";
  remote?: InstanceRemoteInfo;
}

export interface InstanceWriteBody {
  url: string;
  /** Omit to keep the saved key. */
  apiKey?: string;
}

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
  instanceMode: InstanceMode;
  /**
   * The first admin is being created from another device: the setup code
   * printed in the bridge log must be sent with the setup request.
   */
  setupCodeRequired?: boolean;
}

export interface LoginBody {
  username: string;
  password: string;
}

export interface SetupBody {
  username: string;
  password: string;
  passwordConfirm: string;
  /** Required when setup happens from another device (see AuthStatusResponse). */
  setupCode?: string;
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
  instanceMode: InstanceMode;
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
  instanceMode?: InstanceMode;
  /** Last connect/runtime error of the primary connection, if any. */
  lastError?: string;
}

export type NetworkValueSource = "option" | "env" | "config" | "default";

export interface SettingsResponse {
  network: {
    /** Saved values (used on next start unless overridden). */
    bind: string;
    port: number;
    /** Values the server is listening on right now. */
    activeBind: string;
    activePort: number;
    sources: { bind: NetworkValueSource; port: NetworkValueSource };
    /** IPv4 addresses of this machine, for building LAN URLs. */
    lanAddresses: string[];
    lastError?: string;
  };
  mcp: { enabled: boolean };
  server: {
    version: string;
    distribution: HostDistribution;
    startedAt: string;
    nodeVersion: string;
    platform: string;
    dataDir?: string;
  };
}

export interface SettingsWriteBody {
  network?: { bind: string; port: number };
  mcp?: { enabled: boolean };
}

export interface DiagnosticsLogEntry {
  id: number;
  time: string;
  level: "error" | "warn" | "info";
  message: string;
  meta?: Record<string, unknown>;
}

export interface DiagnosticsLogsResponse {
  items: DiagnosticsLogEntry[];
  counts: Record<DiagnosticsLogEntry["level"], number>;
}

export interface SystemDiagnosticsResponse {
  now: string;
  process: {
    startedAt: string;
    uptimeSeconds: number;
    pid: number;
    nodeVersion: string;
    platform: string;
    arch: string;
    memory: { rss: number; heapUsed: number; heapTotal: number };
    cpuPercent: number;
    eventLoopLagMs: number;
  };
  server: {
    version: string;
    distribution: HostDistribution;
    bind: string;
    port: number;
    loopbackOnly: boolean;
    webSocketClients: number;
    mcpEnabled: boolean;
  };
  connection?: {
    id: string;
    name?: string;
    host: string;
    port: number;
    tlsPinned: boolean;
  };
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
  /** True when the user hid the device; only present with ?include=excluded. */
  excluded?: boolean;
}

export type ActivityKind = "state" | "measurement" | "command" | "connection";

/** Who caused a change. "homeserver" = wall switch, logic or another client. */
export type ActivityOrigin =
  | "homeserver"
  | "web"
  | "api"
  | "homekit"
  | "homebridge"
  | "iobroker"
  | "home-assistant"
  | "mcp"
  | "bridge";

export interface ActivityEntry {
  id: number;
  at: string;
  kind: ActivityKind;
  deviceId?: string;
  deviceName?: string;
  roomIds?: string[];
  capability?: string;
  capabilityKind?: string;
  value?: string | number | boolean;
  previous?: string | number | boolean;
  origin?: ActivityOrigin;
  /** API key name or similar, for origin "api". */
  originLabel?: string;
  /** Connection status for kind "connection". */
  status?: string;
}

export interface ActivityResponse {
  items: ActivityEntry[];
  /** Entries matching all filters. */
  total: number;
  /** Matches per kind, ignoring the kind filter (for filter chips). */
  counts: Record<ActivityKind, number>;
  histogram: { start: string; bucketMs: number; values: number[] };
  retentionHours: number;
  recordingSince?: string;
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
  | { type: "api-key"; payload: { action: "created" | "revoked" | "updated"; id: string } }
  | { type: "activity"; payload: ActivityEntry }
  | { type: "device-visibility"; payload: { id: string; excluded: boolean } };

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
