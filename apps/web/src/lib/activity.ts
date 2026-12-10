import type { ActivityEntry, ActivityKind, ActivityResponse } from "@gira-hs/api-contract";
import { api } from "./api.ts";
import { capabilityLabel, formatCapabilityValue } from "./deviceState.ts";

export type { ActivityEntry, ActivityKind, ActivityResponse };

export const KIND_LABELS: Record<ActivityKind, string> = {
  state: "Status changes",
  measurement: "Measurements",
  command: "Commands",
  connection: "Connection",
};

export const KIND_ORDER: ActivityKind[] = ["state", "command", "measurement", "connection"];

export interface ActivityParams {
  kinds?: ActivityKind[];
  deviceId?: string;
  roomId?: string;
  q?: string;
  before?: number;
  limit?: number;
  bucketMs?: number;
  since?: string;
}

export function fetchActivity(params: ActivityParams = {}): Promise<ActivityResponse> {
  const search = new URLSearchParams();
  if (params.kinds?.length) search.set("kinds", params.kinds.join(","));
  if (params.deviceId) search.set("deviceId", params.deviceId);
  if (params.roomId) search.set("roomId", params.roomId);
  if (params.q) search.set("q", params.q);
  if (params.before !== undefined) search.set("before", String(params.before));
  if (params.limit !== undefined) search.set("limit", String(params.limit));
  if (params.bucketMs !== undefined) search.set("bucketMs", String(params.bucketMs));
  if (params.since) search.set("since", params.since);
  const query = search.toString();
  return api<ActivityResponse>(`/api/v1/activity${query ? `?${query}` : ""}`);
}

/** Does a live entry belong to the current filter? */
export function matches(entry: ActivityEntry, params: ActivityParams): boolean {
  if (params.kinds?.length && !params.kinds.includes(entry.kind)) return false;
  if (params.deviceId && entry.deviceId !== params.deviceId) return false;
  if (params.roomId && !entry.roomIds?.includes(params.roomId)) return false;
  if (params.q && !(entry.deviceName ?? "").toLowerCase().includes(params.q.toLowerCase())) {
    return false;
  }
  return true;
}

export function valueText(entry: ActivityEntry, value = entry.value): string {
  if (value === undefined) return "—";
  if (typeof value === "boolean") return value ? "On" : "Off";
  return formatCapabilityValue(entry.capabilityKind ?? "", value);
}

/** One-line description: "Off → On", "21.5 °C", "Set to 50 %". */
export function changeText(entry: ActivityEntry): { from?: string; to: string } {
  if (entry.kind === "connection") {
    return { to: connectionText(entry.status) };
  }
  if (entry.capabilityKind === "position" && entry.kind === "command") {
    return { to: isTrue(entry.value) ? "Move down" : "Move up" };
  }
  if (entry.capabilityKind === "scene_recall") return { to: "Scene recalled" };
  const to = valueText(entry);
  if (entry.previous === undefined || entry.kind === "command") return { to };
  return { from: valueText(entry, entry.previous), to };
}

export function capabilityText(entry: ActivityEntry): string {
  return entry.capabilityKind ? capabilityLabel(entry.capabilityKind) : "";
}

export function connectionText(status?: string): string {
  switch (status) {
    case "ready":
      return "HomeServer connected";
    case "reconnecting":
      return "Connection lost, reconnecting";
    case "disconnected":
      return "HomeServer disconnected";
    case "error":
      return "Connection error";
    default:
      return status ?? "Connection changed";
  }
}

export function originText(entry: ActivityEntry): string {
  switch (entry.origin) {
    case "homeserver":
      return entry.kind === "connection" ? "Bridge" : "HomeServer";
    case "web":
      return "Web app";
    case "api":
      return entry.originLabel ? `API · ${entry.originLabel}` : "API";
    case "homekit":
      return "Apple Home";
    case "homebridge":
      return "Homebridge";
    case "iobroker":
      return "ioBroker";
    case "home-assistant":
      return "Home Assistant";
    case "mcp":
      return "AI assistant";
    default:
      return "Bridge";
  }
}

function isTrue(value: unknown): boolean {
  if (typeof value === "number") return value !== 0;
  if (typeof value === "boolean") return value;
  return ["1", "true", "on"].includes(String(value).toLowerCase());
}

export function numericOf(value: unknown): number | undefined {
  if (typeof value === "boolean") return value ? 1 : 0;
  const parsed = typeof value === "number" ? value : Number.parseFloat(String(value));
  return Number.isFinite(parsed) ? parsed : undefined;
}

export const BOOLEAN_KINDS = new Set(["on", "binary", "contact", "position"]);
export const NUMERIC_KINDS = new Set([
  "brightness",
  "current_temperature",
  "target_temperature",
  "numeric",
]);

export { isTrue };

export function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function hourLabel(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today.getTime() - 86_400_000);
  const time = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (date.toDateString() === today.toDateString()) return `Today · from ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return `Yesterday · from ${time}`;
  return `${date.toLocaleDateString()} · from ${time}`;
}
