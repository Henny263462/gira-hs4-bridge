import type { IncomingMessage } from "node:http";
import type { Server as HttpServer } from "node:http";
import { WebSocketServer } from "ws";
import type { FileStores } from "./persistence/stores.ts";
import { lookupApiKey } from "./persistence/api-keys.ts";
import type { BridgeManager } from "./bridge.ts";
import { parseCookieHeader, SESSION_COOKIE, toWsEvent } from "./app.ts";
import { originAllowed } from "./origin.ts";

export function attachWebSocket(options: {
  server: HttpServer;
  stores: FileStores;
  bridge: BridgeManager;
  allowedOrigins: () => string[];
}): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  options.server.on("upgrade", (request, socket, head) => {
    const path = (request.url ?? "").split("?")[0];
    if (path !== "/api/v1/ws") {
      return;
    }
    void authorizeUpgrade(request, options.stores, options.allowedOrigins()).then((ok) => {
      if (!ok) {
        socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
        socket.destroy();
        return;
      }
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit("connection", ws, request);
      });
    });
  });

  wss.on("connection", (socket) => {
    const send = (event: unknown): void => {
      if (socket.readyState === socket.OPEN) {
        socket.send(JSON.stringify(event));
      }
    };
    for (const event of toWsEvent(
      "primary",
      {
        type: "status",
        status: options.bridge.primary()?.status ?? "disconnected",
      },
      options.bridge.primary(),
    )) {
      send(event);
    }
    const onEvent = (id: string, event: { type: string } & Record<string, unknown>): void => {
      for (const mapped of toWsEvent(id, event, options.bridge.primary())) {
        send(mapped);
      }
    };
    options.bridge.on("event", onEvent);
    socket.on("close", () => options.bridge.off("event", onEvent));
  });

  return wss;
}

export async function authorizeUpgrade(
  request: IncomingMessage,
  stores: FileStores,
  allowed: string[],
): Promise<boolean> {
  if ((await stores.auth.list()).length === 0) {
    return false;
  }
  if (!originAllowed(request.headers.origin, allowed)) {
    return false;
  }
  const header = request.headers.authorization;
  if (typeof header === "string" && header.startsWith("Bearer ")) {
    const token = header.slice("Bearer ".length).trim();
    const key = await lookupApiKey(stores, token);
    return Boolean(key);
  }
  const cookies = parseCookieHeader(request.headers.cookie);
  const sid = cookies[SESSION_COOKIE];
  if (!sid) {
    return false;
  }
  const session = await stores.sessions.get(sid);
  return Boolean(session);
}
