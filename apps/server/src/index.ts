import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { HomeKitBridge } from "@gira-hs/homekit";
import { createLogger } from "@gira-hs/model";
import {
  generateBridgeUsername,
  generateHomeKitPin,
  GiraProductHost,
  PlatformBridgeSource,
  teeLogger,
  type InstanceMode,
} from "@gira-hs/product-host";
import type { GiraProductHostOptions } from "@gira-hs/product-host";

type HostDistribution = NonNullable<GiraProductHostOptions["distribution"]>;

export interface ServerOptions {
  dataDir?: string;
  bind?: string;
  port?: number;
  webDir?: string;
  devOrigin?: string;
  /** server (default) or client of another bridge instance. Env: GIRA_HS_MODE. */
  mode?: InstanceMode;
  /** Client mode target. Env: GIRA_HS_SERVER_URL, GIRA_HS_SERVER_API_KEY. */
  remote?: { url?: string; apiKey?: string };
  /** Which package runs this server. Env: GIRA_HS_DISTRIBUTION (e.g. home-assistant). */
  distribution?: HostDistribution;
  /** Standalone HomeKit bridge. Defaults to on for the standalone distribution only. */
  homekit?: boolean;
}

const DISTRIBUTIONS: HostDistribution[] = [
  "standalone",
  "homebridge",
  "home-assistant",
  "iobroker",
];

function envDistribution(): HostDistribution | undefined {
  const value = process.env.GIRA_HS_DISTRIBUTION as HostDistribution | undefined;
  return value && DISTRIBUTIONS.includes(value) ? value : undefined;
}

function packageVersion(here: string): string {
  try {
    const pkg = JSON.parse(readFileSync(join(here, "../package.json"), "utf8")) as {
      version?: string;
    };
    return pkg.version ?? "0.1.0";
  } catch {
    return "0.1.0";
  }
}

function defaultDataDir(here: string): string {
  if (process.env.GIRA_HS_DATA_DIR) {
    return process.env.GIRA_HS_DATA_DIR;
  }
  const repoRoot = join(here, "../../..");
  if (existsSync(join(repoRoot, "pnpm-workspace.yaml"))) {
    return join(repoRoot, "data");
  }
  return join(process.cwd(), "data");
}

export async function startServer(
  options: ServerOptions = {},
): Promise<{ port: number; close: () => Promise<void>; host: GiraProductHost }> {
  const here = dirname(fileURLToPath(import.meta.url));
  const defaultWeb = join(here, "../../web/build");
  const version = packageVersion(here);
  const distribution = options.distribution ?? envDistribution() ?? "standalone";
  const mode: InstanceMode =
    (options.mode ?? process.env.GIRA_HS_MODE) === "client" ? "client" : "server";
  const withHomeKit =
    options.homekit ??
    (process.env.GIRA_HS_HOMEKIT === "0" ? false : distribution === "standalone");
  const host = new GiraProductHost({
    dataDir: options.dataDir ?? defaultDataDir(here),
    // Left undefined unless given explicitly: the host then resolves
    // GIRA_HS_BIND / GIRA_HS_HTTP_PORT, then the saved settings, then defaults.
    bind: options.bind,
    port: options.port,
    webDir:
      options.webDir ??
      process.env.GIRA_HS_WEB_DIR ??
      (existsSync(defaultWeb) ? defaultWeb : undefined),
    devOrigin:
      options.devOrigin ??
      process.env.GIRA_HS_DEV_ORIGIN ??
      (process.env.NODE_ENV === "production" ? undefined : "http://localhost:5173"),
    distribution,
    instanceMode: mode,
    remote: options.remote ?? {
      url: process.env.GIRA_HS_SERVER_URL || undefined,
      apiKey: process.env.GIRA_HS_SERVER_API_KEY || undefined,
    },
    version,
    embeddedIntegrations: withHomeKit ? [{ id: "homekit", version }] : [],
    logger: createLogger({ name: "gira-hs-server" }),
  });
  if (withHomeKit) {
    registerHomeKit(host, version);
  }
  const started = await host.start();
  return {
    port: started.port,
    close: () => host.stop(),
    host,
  };
}

function registerHomeKit(host: GiraProductHost, version: string): void {
  // Works in both modes: local runtime as server, bridge server as client.
  const source = new PlatformBridgeSource(host, "homekit");
  const homekit = new HomeKitBridge({
    source,
    persistDir: join(host.dataDir, "homekit"),
    logger: teeLogger(createLogger({ name: "gira-hs-homekit" }), host.logs, {
      source: "homekit",
    }),
    publish: process.env.VITEST !== "true" && process.env.GIRA_HS_HOMEKIT !== "0",
    getConfig: async () => {
      const config = await host.stores.config.load();
      const secrets = await host.stores.secrets.load();
      const publicConfig = config.homekit ?? {
        enabled: true,
        bridgeName: "Gira HomeServer",
        port: 51826,
        advertiser: "ciao" as const,
        username: generateBridgeUsername(),
      };
      if (!config.homekit) {
        await host.stores.config.save({ ...config, homekit: publicConfig });
      }
      if (!secrets.homekit?.pin) {
        await host.stores.secrets.save({
          ...secrets,
          homekit: { pin: generateHomeKitPin() },
        });
      }
      const latestSecrets = await host.stores.secrets.load();
      return {
        enabled: publicConfig.enabled,
        bridgeName: publicConfig.bridgeName,
        pin: latestSecrets.homekit?.pin ?? generateHomeKitPin(),
        port: publicConfig.port,
        advertiser: publicConfig.advertiser,
        username: publicConfig.username,
      };
    },
    onSetupUri: async (setupUri) => {
      const secrets = await host.stores.secrets.load();
      await host.stores.secrets.save({
        ...secrets,
        homekit: { pin: secrets.homekit?.pin ?? generateHomeKitPin(), setupUri },
      });
    },
  });
  host.registerIntegration({
    id: "homekit",
    name: "HomeKit",
    version,
    connection: "embedded",
    start: async () => {
      await source.start();
      await homekit.start();
    },
    stop: async () => {
      await homekit.stop();
      await source.stop();
    },
  });
}

const isMain = Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  void startServer();
}
