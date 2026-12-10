import type { IncomingMessage } from "node:http";
import type { Server as HttpServer } from "node:http";
import { WebSocket, WebSocketServer, type RawData } from "ws";
import type { FileStores } from "./persistence/stores.ts";
import { lookupApiKey } from "./persistence/api-keys.ts";
import type { ActivityLog } from "./activity.ts";
import type { BridgeManager } from "./bridge.ts";
import { remoteWsUrl, type InstanceControl } from "./instance.ts";
import { parseCookieHeader, SESSION_COOKIE, toWsEvent } from "./app.ts";
import { originAllowed } from "./origin.ts";

export function attachWebSocket(options: {
  server: HttpServer;
  stores: FileStores;
  bridge: BridgeManager;
  activity?: ActivityLog;
  instance?: InstanceControl;
  allowedOrigins: (hostHeader?: string) => string[];
}): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  options.server.on("upgrade", (request, socket, head) => {
    const path = (request.url ?? "").split("?")[0];
    if (path !== "/api/v1/ws") {
      return;
    }
    void authorizeUpgrade(
      request,
      options.stores,
      options.allowedOrigins(request.headers.host),
    ).then((ok) => {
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
    if (options.instance?.mode === "client") {
      relayToServer(socket, options.instance);
      return;
    }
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
    const onActivity = (entry: unknown): void => send({ type: "activity", payload: entry });
    options.bridge.on("event", onEvent);
    options.activity?.on("entry", onActivity);
    socket.on("close", () => {
      options.bridge.off("event", onEvent);
      options.activity?.off("entry", onActivity);
    });
  });

  return wss;
}

const RELAY_RETRY_MS = 5000;

function rawText(data: RawData): string {
  if (Array.isArray(data)) return Buffer.concat(data).toString("utf8");
  return Buffer.isBuffer(data)
    ? data.toString("utf8")
    : Buffer.from(new Uint8Array(data)).toString("utf8");
}

/**
 * Client mode: the browser stays connected to this instance while events come
 * from the server instance. Reconnects every few seconds and reports the
 * outage as a disconnected status so the UI shows it.
 */
function relayToServer(socket: WebSocket, instance: InstanceControl): void {
  let upstream: WebSocket | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  let reportedDown = false;

  const send = (event: unknown): void => {
    if (socket.readyState === socket.OPEN) {
      socket.send(typeof event === "string" ? event : JSON.stringify(event));
    }
  };
  const reportDown = (): void => {
    if (!reportedDown) {
      reportedDown = true;
      send({ type: "connection", payload: { status: "disconnected" } });
    }
  };
  const schedule = (): void => {
    if (!closed && !retry) {
      retry = setTimeout(() => {
        retry = undefined;
        connect();
      }, RELAY_RETRY_MS);
    }
  };
  const connect = (): void => {
    const target = instance.target();
    if (closed) return;
    if (!target) {
      reportDown();
      schedule();
      return;
    }
    const ws = new WebSocket(remoteWsUrl(target), {
      headers: { Authorization: `Bearer ${target.apiKey}` },
      handshakeTimeout: 8000,
    });
    upstream = ws;
    ws.on("open", () => {
      reportedDown = false;
    });
    ws.on("message", (data) => send(rawText(data)));
    ws.on("error", () => undefined);
    ws.on("close", () => {
      // A replaced connection (server changed) must not schedule a second one.
      if (upstream !== ws) return;
      upstream = undefined;
      reportDown();
      schedule();
    });
  };
  const offChange = instance.onChange(() => {
    upstream?.terminate();
    upstream = undefined;
    if (retry) clearTimeout(retry);
    retry = undefined;
    connect();
  });
  socket.on("close", () => {
    closed = true;
    offChange();
    if (retry) clearTimeout(retry);
    upstream?.terminate();
  });
  connect();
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
