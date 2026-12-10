import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as utils from "@iobroker/adapter-core";
import { createLogger } from "@gira-hs/model";
import { GiraIoBrokerAdapter, type GiraNativeConfig, type IoBrokerApi } from "./adapter.ts";

const ADAPTER_NAME = "gira-hs";
// dist/main.cjs → package root (import.meta.url is shimmed in the CJS build)
const here = dirname(fileURLToPath(import.meta.url));
const packageRoot = join(here, "..");

function version(): string {
  try {
    const pkg = JSON.parse(readFileSync(join(packageRoot, "package.json"), "utf8")) as {
      version?: string;
    };
    return pkg.version ?? "0.1.0";
  } catch {
    return "0.1.0";
  }
}

function webDir(): string | undefined {
  const dir = join(packageRoot, "web");
  return existsSync(join(dir, "index.html")) ? dir : undefined;
}

export function createAdapter(options: Partial<utils.AdapterOptions> = {}): utils.AdapterInstance {
  let gira: GiraIoBrokerAdapter | undefined;
  const adapter: utils.AdapterInstance = new utils.Adapter({
    ...options,
    name: ADAPTER_NAME,
    ready: async () => {
      // Each instance keeps its users, keys and HomeServer login in its own folder.
      const dataDir = join(utils.getAbsoluteInstanceDataDir(adapter), "bridge");
      gira = new GiraIoBrokerAdapter(adapter as unknown as IoBrokerApi, {
        config: adapter.config as GiraNativeConfig,
        dataDir,
        version: version(),
        webDir: webDir(),
        logger: createLogger({ name: `${ADAPTER_NAME}.${adapter.instance}`, level: "info" }),
      });
      try {
        await gira.start();
      } catch (error) {
        adapter.log.error(
          `Start failed: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    },
    stateChange: (id, state) => {
      void gira?.onStateChange(id, state as never);
    },
    unload: (callback) => {
      void (gira?.stop() ?? Promise.resolve()).finally(() => callback());
    },
  });
  return adapter;
}

export default createAdapter;

// js-controller starts the adapter as its own process (common.compact is false).
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  createAdapter();
}
