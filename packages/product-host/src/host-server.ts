import { createServer as createHttpServer } from "node:http";
import type { IncomingMessage, Server as HttpServer, ServerResponse } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { getRequestListener } from "@hono/node-server";
import type { WebSocketServer } from "ws";
import { attachWebSocket } from "./ws.ts";

export interface HostListener {
  server: HttpServer;
  wss: WebSocketServer;
  port: number;
}

export async function openHostListener(options: {
  fetch: Parameters<typeof getRequestListener>[0];
  https?: { cert: string; key: string };
  serveMcp?: (request: IncomingMessage, response: ServerResponse) => Promise<void>;
  websocket: Omit<Parameters<typeof attachWebSocket>[0], "server">;
  bind: string;
  port: number;
}): Promise<HostListener> {
  const listener = getRequestListener(options.fetch);
  const serveMcp = options.serveMcp;
  const handler = (request: IncomingMessage, response: ServerResponse): void => {
    const path = (request.url ?? "").split("?")[0];
    if (path === "/mcp" && serveMcp) {
      void serveMcp(request, response);
      return;
    }
    void listener(request, response);
  };
  const server = options.https
    ? createHttpsServer({ cert: options.https.cert, key: options.https.key }, handler)
    : createHttpServer(handler);
  const wss = attachWebSocket({ ...options.websocket, server });
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(options.port, options.bind, () => {
        server.off("error", reject);
        resolve();
      });
    });
  } catch (error) {
    wss.close();
    throw error;
  }
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Product host failed to bind");
  }
  return { server, wss, port: address.port };
}

export async function closeHostListener(
  wss: WebSocketServer | undefined,
  server: HttpServer | undefined,
): Promise<void> {
  if (wss) {
    for (const client of wss.clients) {
      client.terminate();
    }
    await new Promise<void>((resolve) => wss.close(() => resolve()));
  }
  if (server) {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}
