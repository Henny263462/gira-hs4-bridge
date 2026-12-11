import type { IncomingMessage, ServerResponse } from "node:http";
import type { HostDistribution, ProductHostMode } from "@gira-hs/api-contract";
import type { Logger } from "@gira-hs/model";
import type { EmbeddedIntegration } from "./integrations/registry.ts";
import type { InstanceMode, RemoteSettings } from "./instance.ts";

export type NetworkValueSource = "option" | "env" | "config" | "default";

export interface GiraProductHostOptions {
  dataDir: string;
  bind?: string;
  port?: number;
  logger?: Logger;
  distribution?: HostDistribution;
  mode?: ProductHostMode;
  version?: string;
  embeddedIntegrations?: EmbeddedIntegration[];
  webDir?: string;
  devOrigin?: string;
  trustProxy?: boolean;
  https?: { cert: string; key: string };
  managementEnabled?: boolean;
  handleMcp?: (request: IncomingMessage, response: ServerResponse) => Promise<void>;
  instanceMode?: InstanceMode;
  remote?: RemoteSettings;
}

export function resolveNetworkDefaults(options: Pick<GiraProductHostOptions, "bind" | "port">): {
  bind: string;
  bindSource: NetworkValueSource;
  port: number;
  portSource: NetworkValueSource;
} {
  return {
    bindSource:
      options.bind !== undefined ? "option" : process.env.GIRA_HS_BIND ? "env" : "default",
    portSource:
      options.port !== undefined ? "option" : process.env.GIRA_HS_HTTP_PORT ? "env" : "default",
    bind: options.bind ?? process.env.GIRA_HS_BIND ?? "127.0.0.1",
    port: options.port ?? Number(process.env.GIRA_HS_HTTP_PORT ?? 8787),
  };
}
