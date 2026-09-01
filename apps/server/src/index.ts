import { existsSync } from "node:fs";
import type { Server as HttpServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { WebSocketServer } from "ws";
import { createLogger } from "@gira-hs/model";
import { createApp } from "./app.ts";
import { BridgeManager } from "./bridge.ts";
import { FileStores } from "./stores.ts";

const logger = createLogger({ name: "gira-hs-server" });

export interface ServerOptions {
  dataDir?: string;
  bind?: string;
  port?: number;
  webDir?: string;
  accessToken?: string;
}

export async function startServer(
  options: ServerOptions = {},
): Promise<{ port: number; close: () => Promise<void> }> {
  const dataDir = options.dataDir ?? process.env.GIRA_HS_DATA_DIR ?? join(process.cwd(), "data");
  const bind = options.bind ?? process.env.GIRA_HS_BIND ?? "127.0.0.1";
  const port = options.port ?? Number(process.env.GIRA_HS_HTTP_PORT ?? 8787);
  const accessToken = options.accessToken ?? process.env.GIRA_HS_ACCESS_TOKEN;
  const here = dirname(fileURLToPath(import.meta.url));
  const defaultWeb = join(here, "../../web/build");
  const webDir =
    options.webDir ??
    process.env.GIRA_HS_WEB_DIR ??
    (existsSync(defaultWeb) ? defaultWeb : undefined);

  const loopback = bind === "127.0.0.1" || bind === "localhost" || bind === "::1";
  if (!loopback && !accessToken) {
    throw new Error("External bind requires GIRA_HS_ACCESS_TOKEN");
  }

  const stores = new FileStores(dataDir);
  const bridge = new BridgeManager(logger);
  const app = createApp({ bridge, stores, webDir, accessToken, bind });

  const config = await stores.loadConfig();
  const primary =
    config.connections.find((item) => item.id === config.primaryId) ?? config.connections[0];
  if (primary) {
    try {
      await bridge.upsert(await stores.toRuntimeConfig(primary), true);
    } catch (error) {
      logger.warn("Initial HomeServer connect failed", {
        error: error instanceof Error ? error.message : "unknown",
      });
    }
  }

  const server = serve({ fetch: app.fetch, hostname: bind, port });
  const wss = new WebSocketServer({ server: server as unknown as HttpServer, path: "/api/v1/ws" });
  wss.on("connection", (socket) => {
    const send = (type: string, payload: Record<string, unknown>): void => {
      socket.send(JSON.stringify({ type, payload }));
    };
    send("connection", { status: bridge.primary()?.status ?? "disconnected" });
    const onEvent = (_id: string, event: { type: string } & Record<string, unknown>): void => {
      if (event.type === "status") send("connection", event);
      else if (event.type === "state") send("state", event);
      else if (event.type === "project")
        send("project", {
          projectId: (event.project as { projectId?: string } | undefined)?.projectId,
        });
      else if (event.type === "ready") send("discovery", { phase: "ready" });
    };
    bridge.on("event", onEvent);
    socket.on("close", () => bridge.off("event", onEvent));
  });

  logger.info("gira-hs-server listening", { bind, port });
  return {
    port,
    close: async () => {
      await bridge.disconnectAll();
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    },
  };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain || process.argv[1]?.endsWith("index.ts") || process.argv[1]?.endsWith("index.mjs")) {
  void startServer();
}
