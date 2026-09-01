import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { EmbeddedBridgeSource } from "@gira-hs/integration-sdk";
import { HomeKitBridge } from "@gira-hs/homekit";
import { createLogger } from "@gira-hs/model";
import { generateBridgeUsername, generateHomeKitPin, GiraProductHost } from "@gira-hs/product-host";

export interface ServerOptions {
  dataDir?: string;
  bind?: string;
  port?: number;
  webDir?: string;
  devOrigin?: string;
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
  const host = new GiraProductHost({
    dataDir: options.dataDir ?? defaultDataDir(here),
    bind: options.bind ?? process.env.GIRA_HS_BIND ?? "127.0.0.1",
    port: options.port ?? Number(process.env.GIRA_HS_HTTP_PORT ?? 8787),
    webDir:
      options.webDir ??
      process.env.GIRA_HS_WEB_DIR ??
      (existsSync(defaultWeb) ? defaultWeb : undefined),
    devOrigin:
      options.devOrigin ??
      process.env.GIRA_HS_DEV_ORIGIN ??
      (process.env.NODE_ENV === "production" ? undefined : "http://localhost:5173"),
    distribution: "standalone",
    version,
    embeddedIntegrations: [{ id: "homekit", version }],
    logger: createLogger({ name: "gira-hs-server" }),
  });
  const source = new EmbeddedBridgeSource({
    getRuntime: () => host.primary(),
    subscribe: (listener) =>
      host.subscribe((_id, event) => listener(event as Parameters<typeof listener>[0])),
  });
  const homekit = new HomeKitBridge({
    source,
    persistDir: join(host.dataDir, "homekit"),
    logger: createLogger({ name: "gira-hs-homekit" }),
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
    start: () => homekit.start(),
    stop: () => homekit.stop(),
  });
  const started = await host.start();
  return {
    port: started.port,
    close: () => host.stop(),
    host,
  };
}

const isMain = Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  void startServer();
}
