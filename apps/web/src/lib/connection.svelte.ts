import type { StatusResponse } from "@gira-hs/api-contract";
import { api } from "./api.ts";
import { connectEvents } from "./ws.ts";

export type Tone = "ok" | "warn" | "danger" | "idle";

/** Live connection state shared by the sidebar and the dashboard. */
export const connection = $state({
  loaded: false,
  status: "disconnected" as string,
  lastError: undefined as string | undefined,
  primaryConnectionId: undefined as string | undefined,
});

export function toneFor(status: string, hasConnection: boolean): Tone {
  if (!hasConnection) return "idle";
  if (status === "ready") return "ok";
  if (status === "disconnected" || status === "error") return "danger";
  return "warn";
}

export function labelFor(status: string, hasConnection: boolean): string {
  if (!hasConnection) return "No HomeServer configured";
  switch (status) {
    case "ready":
      return "HomeServer connected";
    case "connecting":
    case "authenticating":
    case "session":
      return "Connecting…";
    case "loading_project":
      return "Loading project…";
    case "scanning":
      return "Scanning devices…";
    case "reconnecting":
      return "Reconnecting…";
    default:
      return "HomeServer offline";
  }
}

export async function refreshConnection(): Promise<void> {
  try {
    const status = await api<StatusResponse>("/api/v1/status");
    connection.status = status.status;
    connection.lastError = status.lastError;
    connection.primaryConnectionId = status.primaryConnectionId;
  } finally {
    connection.loaded = true;
  }
}

let stopEvents: (() => void) | undefined;
let pollTimer: ReturnType<typeof setInterval> | undefined;
let users = 0;

/** Start live updates (WebSocket + slow poll for lastError). Returns a stop function. */
export function watchConnection(): () => void {
  users += 1;
  if (users === 1) {
    void refreshConnection().catch(() => undefined);
    stopEvents = connectEvents((event) => {
      if (event.type === "connection" && event.payload.status) {
        connection.status = String(event.payload.status);
        if (connection.status === "ready") {
          connection.lastError = undefined;
        } else if (["disconnected", "error", "reconnecting"].includes(connection.status)) {
          // The error text is not part of the WS event; fetch it.
          void refreshConnection().catch(() => undefined);
        }
      }
    });
    pollTimer = setInterval(() => void refreshConnection().catch(() => undefined), 15_000);
  }
  return () => {
    users -= 1;
    if (users === 0) {
      stopEvents?.();
      stopEvents = undefined;
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = undefined;
    }
  };
}
