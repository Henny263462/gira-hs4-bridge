import type { PlatformConfig } from "homebridge";
import type { InstanceMode } from "@gira-hs/product-host";

export interface GiraConfig extends PlatformConfig {
  host?: string;
  port?: number;
  username?: string;
  password?: string;
  tls?: { fingerprint?: string };
  designId?: string;
  dataDir?: string;
  mode?: InstanceMode;
  client?: { url?: string; apiKey?: string };
  connectionMode?: "embedded" | "external";
  external?: { url?: string; apiKey?: string };
  management?: {
    enabled?: boolean;
    bind?: string;
    port?: number;
  };
}

export function resolveInstanceConfig(config: GiraConfig): {
  mode: InstanceMode;
  remote: { url?: string; apiKey?: string };
} {
  const mode: InstanceMode =
    config.mode === "client" || config.mode === "server"
      ? config.mode
      : config.connectionMode === "external"
        ? "client"
        : "server";
  const remote = {
    url: config.client?.url || config.external?.url || undefined,
    apiKey: config.client?.apiKey || config.external?.apiKey || undefined,
  };
  return { mode, remote };
}
