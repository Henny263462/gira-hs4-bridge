import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createLogger } from "@gira-hs/model";
import { GiraProductHost } from "@gira-hs/product-host";

export interface ServerOptions {
  dataDir?: string;
  bind?: string;
  port?: number;
  webDir?: string;
  devOrigin?: string;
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
): Promise<{ port: number; close: () => Promise<void> }> {
  const here = dirname(fileURLToPath(import.meta.url));
  const defaultWeb = join(here, "../../web/build");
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
    mode: "standalone",
    logger: createLogger({ name: "gira-hs-server" }),
  });
  const started = await host.start();
  return {
    port: started.port,
    close: () => host.stop(),
  };
}

const isMain = Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  void startServer();
}
