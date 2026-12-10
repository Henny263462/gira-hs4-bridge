import { EventEmitter } from "node:events";
import { appendFile, readFile } from "node:fs/promises";
import type {
  ActivityEntry,
  ActivityKind,
  ActivityOrigin,
  ActivityResponse,
} from "@gira-hs/api-contract";
import type { GiraRuntime } from "@gira-hs/runtime";
import type { BridgeManager } from "./bridge.ts";
import { roomIdsFor } from "./devices.ts";
import { writeAtomicFile } from "./persistence/atomic.ts";

export const ACTIVITY_KINDS: ActivityKind[] = ["state", "measurement", "command", "connection"];

const HOUR = 3_600_000;
const MEASUREMENT_KINDS = new Set(["current_temperature", "numeric"]);
/** Capability kinds whose values are commands or noise rather than state. */
const IGNORED_KINDS = new Set(["momentary", "pin", "tilt", "scene_learn", "generic"]);
const CONNECTION_STATES = new Set(["ready", "disconnected", "error", "reconnecting"]);
const ORIGINS = new Set<ActivityOrigin>([
  "homeserver",
  "web",
  "api",
  "homekit",
  "homebridge",
  "iobroker",
  "home-assistant",
  "mcp",
  "bridge",
]);

export interface ActivityQuery {
  since?: number;
  until?: number;
  deviceId?: string;
  roomId?: string;
  kinds?: ActivityKind[];
  q?: string;
  /** Return entries older than this id (pagination). */
  before?: number;
  limit?: number;
  bucketMs?: number;
}

export interface ActivityLogOptions {
  /** JSONL file; omit to keep history in memory only. */
  file?: string;
  retentionMs?: number;
  maxEntries?: number;
  now?: () => number;
}

/**
 * Server-side history of everything that happened on the HomeServer: state
 * changes from wall switches and logic, measurements, commands sent through
 * the bridge, and connection changes. Runs whether or not a browser is open,
 * keeps the last `retentionMs` (12 h) and survives restarts via a JSONL file.
 */
export class ActivityLog extends EventEmitter {
  readonly retentionMs: number;
  private readonly maxEntries: number;
  private readonly file?: string;
  private readonly now: () => number;
  private entries: ActivityEntry[] = [];
  private seq = 0;
  private lastValues = new Map<string, unknown>();
  private lastStatus = new Map<string, string>();
  private pending: string[] = [];
  private flushTimer: ReturnType<typeof setTimeout> | undefined;
  private compactTimer: ReturnType<typeof setInterval> | undefined;
  private writing: Promise<void> = Promise.resolve();
  recordingSince: number | undefined;

  constructor(options: ActivityLogOptions = {}) {
    super();
    this.setMaxListeners(0);
    this.file = options.file;
    this.retentionMs = options.retentionMs ?? 12 * HOUR;
    this.maxEntries = options.maxEntries ?? 100_000;
    this.now = options.now ?? Date.now;
  }

  async load(): Promise<void> {
    if (!this.file) return;
    let raw = "";
    try {
      raw = await readFile(this.file, "utf8");
    } catch {
      return;
    }
    const cutoff = this.now() - this.retentionMs;
    const loaded: ActivityEntry[] = [];
    for (const line of raw.split("\n")) {
      if (!line.trim()) continue;
      try {
        const entry = JSON.parse(line) as ActivityEntry;
        if (Date.parse(entry.at) >= cutoff) loaded.push(entry);
      } catch {
        /* skip a torn last line */
      }
    }
    this.entries = loaded.slice(-this.maxEntries);
    this.seq = this.entries.reduce((max, entry) => Math.max(max, entry.id), 0);
    if (this.entries[0]) this.recordingSince = Date.parse(this.entries[0].at);
    await this.compact();
  }

  /** Listen to every runtime of the bridge. Returns a detach function. */
  attach(bridge: BridgeManager): () => void {
    const onEvent = (id: string, event: { type: string } & Record<string, unknown>): void => {
      this.handle(bridge.get(id), id, event);
    };
    bridge.on("event", onEvent);
    this.compactTimer ??= setInterval(() => void this.compact(), HOUR);
    this.compactTimer.unref?.();
    return () => {
      bridge.off("event", onEvent);
      if (this.compactTimer) clearInterval(this.compactTimer);
      this.compactTimer = undefined;
    };
  }

  private handle(
    runtime: GiraRuntime | undefined,
    connectionId: string,
    event: { type: string } & Record<string, unknown>,
  ): void {
    if (event.type === "status") {
      const status = String(event.status);
      if (!CONNECTION_STATES.has(status) || this.lastStatus.get(connectionId) === status) return;
      const previous = this.lastStatus.get(connectionId);
      this.lastStatus.set(connectionId, status);
      // The very first "ready" after start is not news.
      if (previous === undefined && status === "ready") return;
      this.record({ kind: "connection", status, origin: "homeserver" });
      return;
    }
    if (event.type === "state") {
      const ko = String(event.ko);
      const value = event.value as string | number;
      const previous = this.lastValues.get(ko);
      this.lastValues.set(ko, value);
      // Scan values only seed the baseline; live values that did not change are noise.
      if (event.source !== "live" || previous === value || !runtime) return;
      for (const device of runtime.devices) {
        const capability = device.capabilities.find((item) => item.ko === ko);
        if (!capability || IGNORED_KINDS.has(capability.kind)) continue;
        this.record({
          kind: MEASUREMENT_KINDS.has(capability.kind) ? "measurement" : "state",
          deviceId: device.id,
          deviceName: device.name,
          roomIds: roomIdsFor(runtime, device.id),
          capability: capability.id,
          capabilityKind: capability.kind,
          value,
          previous: previous as string | number | undefined,
          origin: "homeserver",
        });
        return;
      }
      return;
    }
    if (event.type === "write") {
      const deviceId = String(event.deviceId);
      const device = runtime?.allDevices.find((item) => item.id === deviceId);
      const origin = ORIGINS.has(event.origin as ActivityOrigin)
        ? (event.origin as ActivityOrigin)
        : "bridge";
      this.record({
        kind: "command",
        deviceId,
        deviceName: device?.name ?? deviceId,
        roomIds: roomIdsFor(runtime, deviceId),
        capability: String(event.capabilityId),
        capabilityKind: String(event.kind),
        value: event.value as string | number | boolean,
        origin,
        originLabel: typeof event.originLabel === "string" ? event.originLabel : undefined,
      });
    }
  }

  record(entry: Omit<ActivityEntry, "id" | "at">): ActivityEntry {
    const now = this.now();
    const full: ActivityEntry = { id: ++this.seq, at: new Date(now).toISOString(), ...entry };
    this.recordingSince ??= now;
    this.entries.push(full);
    if (this.entries.length > this.maxEntries) {
      this.entries.splice(0, this.entries.length - this.maxEntries);
    }
    this.prune();
    this.emit("entry", full);
    if (this.file) {
      this.pending.push(JSON.stringify(full));
      this.flushTimer ??= setTimeout(() => void this.flush(), 2_000);
    }
    return full;
  }

  query(query: ActivityQuery = {}): ActivityResponse {
    this.prune();
    const now = this.now();
    const until = query.until ?? now;
    const since = Math.max(query.since ?? now - this.retentionMs, now - this.retentionMs);
    const limit = Math.min(Math.max(query.limit ?? 200, 1), 1000);
    const bucketMs = query.bucketMs ?? 10 * 60_000;
    const needle = query.q?.trim().toLowerCase();
    const kinds = query.kinds?.length ? new Set(query.kinds) : undefined;

    const counts: Record<ActivityKind, number> = {
      state: 0,
      measurement: 0,
      command: 0,
      connection: 0,
    };
    const start = Math.floor(since / bucketMs) * bucketMs;
    const values = Array.from({ length: Math.ceil((until - start) / bucketMs) || 1 }, () => 0);
    const items: ActivityEntry[] = [];
    let total = 0;

    // Newest first.
    for (let index = this.entries.length - 1; index >= 0; index -= 1) {
      const entry = this.entries[index]!;
      const at = Date.parse(entry.at);
      if (at < since) break;
      if (at > until) continue;
      if (query.deviceId && entry.deviceId !== query.deviceId) continue;
      if (query.roomId && !entry.roomIds?.includes(query.roomId)) continue;
      if (needle && !(entry.deviceName ?? entry.status ?? "").toLowerCase().includes(needle)) {
        continue;
      }
      counts[entry.kind] += 1;
      if (kinds && !kinds.has(entry.kind)) continue;
      total += 1;
      const bucket = Math.floor((at - start) / bucketMs);
      if (bucket >= 0 && bucket < values.length) values[bucket] = (values[bucket] ?? 0) + 1;
      if (query.before !== undefined && entry.id >= query.before) continue;
      if (items.length < limit) items.push(entry);
    }

    return {
      items,
      total,
      counts,
      histogram: { start: new Date(start).toISOString(), bucketMs, values },
      retentionHours: Math.round(this.retentionMs / HOUR),
      recordingSince:
        this.recordingSince !== undefined ? new Date(this.recordingSince).toISOString() : undefined,
    };
  }

  private prune(): void {
    const cutoff = this.now() - this.retentionMs;
    let drop = 0;
    while (drop < this.entries.length && Date.parse(this.entries[drop]!.at) < cutoff) drop += 1;
    if (drop) this.entries.splice(0, drop);
  }

  async flush(): Promise<void> {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = undefined;
    if (!this.file || !this.pending.length) return this.writing;
    const lines = `${this.pending.join("\n")}\n`;
    this.pending = [];
    const file = this.file;
    this.writing = this.writing
      .then(() => appendFile(file, lines, { mode: 0o600 }))
      .catch(() => {
        /* history is best effort; never crash the host over it */
      });
    return this.writing;
  }

  /** Rewrite the file with only the entries inside the retention window. */
  async compact(): Promise<void> {
    if (!this.file) return;
    await this.flush();
    this.prune();
    const file = this.file;
    const body = this.entries.map((entry) => JSON.stringify(entry)).join("\n");
    this.writing = this.writing
      .then(() => writeAtomicFile(file, body ? `${body}\n` : ""))
      .catch(() => undefined);
    await this.writing;
  }

  async close(): Promise<void> {
    if (this.compactTimer) clearInterval(this.compactTimer);
    this.compactTimer = undefined;
    await this.flush();
  }
}
