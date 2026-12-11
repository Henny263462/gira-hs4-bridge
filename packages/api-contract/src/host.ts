import type { ConnectionStatus } from "@gira-hs/model";
import { API_VERSION, MCP_HTTP_PATH } from "./constants.ts";
import type { HostDistribution, InstanceMode, ProductHostMode } from "./instance.ts";

export type IntegrationConnection = "embedded" | "api" | "none";

export type IntegrationLifecycle = "active" | "inactive" | "available" | "coming_soon";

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
  hostMode: ProductHostMode;
  instanceMode?: InstanceMode;
  lastError?: string;
}

export interface IntegrationDto extends IntegrationStatus {}

export interface IntegrationsResponse {
  distribution: HostDistribution;
  hostMode: ProductHostMode;
  embeddedServer: boolean;
  items: IntegrationStatus[];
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
