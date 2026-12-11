export type HostDistribution = "standalone" | "homebridge" | "home-assistant" | "iobroker";

export type ProductHostMode = HostDistribution;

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
  remoteUrl?: string;
  apiKeyConfigured: boolean;
  source: "platform" | "config";
  remote?: InstanceRemoteInfo;
}

export interface InstanceWriteBody {
  url: string;
  apiKey?: string;
}
