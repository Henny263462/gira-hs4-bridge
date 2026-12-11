import type { Context, Hono } from "hono";
import type { HostDistribution, NetworkValueSource, ProductHostMode } from "@gira-hs/api-contract";
import type { ActivityLog } from "./activity.ts";
import type { AuthPrincipal } from "./auth/principal.ts";
import type { BridgeManager } from "./bridge.ts";
import type { InstanceControl, InstanceMode } from "./instance.ts";
import type { IntegrationRegistry } from "./integrations/registry.ts";
import type { LogBuffer } from "./log-buffer.ts";
import type { FileStores } from "./persistence/stores.ts";
import type { SetupGate } from "./setup-gate.ts";

export interface NetworkControl {
  active(): { bind: string; port: number };
  sources(): { bind: NetworkValueSource; port: NetworkValueSource };
  lastError(): string | undefined;
  startedAt: Date;
  apply(bind: string, port: number): Promise<void>;
}

export interface AppOptions {
  bridge: BridgeManager;
  stores: FileStores;
  webDir?: string;
  bind: string;
  port: number;
  mode: ProductHostMode;
  distribution?: HostDistribution;
  version?: string;
  registry?: IntegrationRegistry;
  managementEnabled?: boolean;
  restartIntegration?: (id: string) => Promise<void>;
  publicBaseUrl?: string;
  devOrigin?: string;
  trustProxy?: boolean;
  setupGate: SetupGate;
  network?: NetworkControl;
  dataDir?: string;
  logs?: LogBuffer;
  activity?: ActivityLog;
  webSocketClients?: () => number;
  instance?: InstanceControl;
}

export type AppEnv = { Variables: { principal: AuthPrincipal | null } };

export type App = Hono<AppEnv>;

export interface AppContext {
  options: AppOptions;
  bridge: BridgeManager;
  stores: FileStores;
  bind: string;
  port: number;
  version: string;
  managementEnabled: boolean;
  trustProxy: boolean;
  distribution: HostDistribution;
  instanceMode: InstanceMode;
  registry: IntegrationRegistry;
}

export const PLATFORM_NAMES: Record<HostDistribution, string> = {
  standalone: "server",
  homebridge: "Homebridge",
  "home-assistant": "Home Assistant add-on",
  iobroker: "ioBroker adapter",
};

export function deny(c: Context, message = "Insufficient scope") {
  return c.json({ error: { code: "AuthenticationError", message } }, 403);
}
