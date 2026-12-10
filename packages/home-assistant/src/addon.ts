import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createLogger } from "@gira-hs/model";
import { GiraProductHost, type InstanceMode } from "@gira-hs/product-host";

/** /data/options.json as written by the Supervisor from config.yaml. */
export interface AddonOptions {
  mode?: InstanceMode;
  server_url?: string;
  server_api_key?: string;
  log_level?: "debug" | "info" | "warn" | "error";
}

export function readOptions(file: string): AddonOptions {
  try {
    return JSON.parse(readFileSync(file, "utf8")) as AddonOptions;
  } catch {
    return {};
  }
}

export async function startAddon(input: {
  options: AddonOptions;
  dataDir: string;
  port?: number;
  bind?: string;
  webDir?: string;
  version?: string;
}): Promise<GiraProductHost> {
  const { options } = input;
  const mode: InstanceMode = options.mode === "client" ? "client" : "server";
  const version = input.version ?? "0.1.0";
  const host = new GiraProductHost({
    dataDir: input.dataDir,
    // Inside the add-on container; Home Assistant maps the port to the host.
    bind: input.bind ?? "0.0.0.0",
    port: input.port ?? 8787,
    distribution: "home-assistant",
    instanceMode: mode,
    remote: {
      url: options.server_url || undefined,
      apiKey: options.server_api_key || undefined,
    },
    version,
    embeddedIntegrations: [{ id: "home-assistant", version }],
    webDir: input.webDir,
    logger: createLogger({ name: "gira-hs-addon", level: options.log_level ?? "info" }),
  });
  await host.start();
  return host;
}

function appVersion(here: string): string {
  try {
    return (
      (JSON.parse(readFileSync(join(here, "package.json"), "utf8")) as { version?: string })
        .version ?? "0.1.0"
    );
  } catch {
    return "0.1.0";
  }
}

const isMain = Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const here = dirname(fileURLToPath(import.meta.url));
  const web = join(here, "web");
  const host = await startAddon({
    options: readOptions(process.env.GIRA_HS_OPTIONS ?? "/data/options.json"),
    dataDir: process.env.GIRA_HS_DATA_DIR ?? "/data/bridge",
    port: Number(process.env.GIRA_HS_HTTP_PORT ?? 8787),
    webDir: existsSync(join(web, "index.html")) ? web : undefined,
    version: appVersion(here),
  });
  const shutdown = () => {
    void host.stop().finally(() => process.exit(0));
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}
