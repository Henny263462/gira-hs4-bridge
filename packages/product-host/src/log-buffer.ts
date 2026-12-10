import { redactRecord } from "@gira-hs/model";
import type { Logger, LogLevel } from "@gira-hs/model";
import type { DiagnosticsLogEntry } from "@gira-hs/api-contract";

const LEVEL_ORDER: Record<LogLevel, number> = {
  error: 0,
  warn: 1,
  info: 2,
  debug: 3,
  trace: 4,
};

/** Keeps the most recent log entries in memory for the diagnostics page. */
export class LogBuffer {
  private readonly entries: DiagnosticsLogEntry[] = [];
  private sequence = 0;

  constructor(private readonly capacity = 300) {}

  push(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
    // Only operational levels; debug/trace would flood the buffer.
    if (LEVEL_ORDER[level] > LEVEL_ORDER.info) {
      return;
    }
    this.sequence += 1;
    this.entries.push({
      id: this.sequence,
      time: new Date().toISOString(),
      level: level as DiagnosticsLogEntry["level"],
      message,
      ...(meta && Object.keys(meta).length > 0 ? { meta: safeMeta(meta) } : {}),
    });
    if (this.entries.length > this.capacity) {
      this.entries.splice(0, this.entries.length - this.capacity);
    }
  }

  /** Newest first. */
  list(options: { limit?: number; minLevel?: LogLevel } = {}): DiagnosticsLogEntry[] {
    const max = LEVEL_ORDER[options.minLevel ?? "info"];
    const out = this.entries.filter((entry) => LEVEL_ORDER[entry.level] <= max).reverse();
    return out.slice(0, options.limit ?? this.capacity);
  }

  counts(): Record<DiagnosticsLogEntry["level"], number> {
    const counts = { error: 0, warn: 0, info: 0 };
    for (const entry of this.entries) {
      counts[entry.level] += 1;
    }
    return counts;
  }
}

function safeMeta(meta: Record<string, unknown>): Record<string, unknown> {
  const plain = Object.fromEntries(
    Object.entries(meta).map(([key, value]) => [
      key,
      value instanceof Error ? value.message : value,
    ]),
  );
  const redacted = redactRecord(plain);
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(redacted)) {
    if (value instanceof Error) {
      out[key] = value.message;
    } else if (typeof value === "bigint") {
      out[key] = value.toString();
    } else if (value === null || ["string", "number", "boolean"].includes(typeof value)) {
      out[key] =
        typeof value === "string" && value.length > 500 ? `${value.slice(0, 500)}…` : value;
    } else {
      try {
        out[key] = JSON.parse(JSON.stringify(value)) as unknown;
      } catch {
        out[key] = Object.prototype.toString.call(value);
      }
    }
  }
  return out;
}

/** Wraps a logger so every entry is also recorded in the buffer. */
export function teeLogger(
  base: Logger,
  buffer: LogBuffer,
  bindings: Record<string, unknown> = {},
): Logger {
  const record =
    (level: LogLevel) =>
    (message: string, meta?: Record<string, unknown>): void => {
      base[level](message, meta);
      buffer.push(level, message, { ...bindings, ...meta });
    };
  return {
    error: record("error"),
    warn: record("warn"),
    info: record("info"),
    debug: record("debug"),
    trace: record("trace"),
    child: (next) => teeLogger(base.child(next), buffer, { ...bindings, ...next }),
  };
}
