import { redactRecord } from "./redact.ts";
import type { LogLevel } from "./types.ts";

export interface Logger {
  error(message: string, meta?: Record<string, unknown>): void;
  warn(message: string, meta?: Record<string, unknown>): void;
  info(message: string, meta?: Record<string, unknown>): void;
  debug(message: string, meta?: Record<string, unknown>): void;
  trace(message: string, meta?: Record<string, unknown>): void;
  child(bindings: Record<string, unknown>): Logger;
}

const LEVEL_ORDER: Record<LogLevel, number> = {
  error: 0,
  warn: 1,
  info: 2,
  debug: 3,
  trace: 4,
};

export function createLogger(options?: { level?: LogLevel; name?: string }): Logger {
  const min = LEVEL_ORDER[options?.level ?? "info"];
  const name = options?.name ?? "gira-hs";

  const write = (level: LogLevel, message: string, meta?: Record<string, unknown>): void => {
    if (LEVEL_ORDER[level] > min) {
      return;
    }
    const payload = {
      level,
      name,
      message,
      ...(meta ? redactRecord(meta) : {}),
    };
    const line = JSON.stringify(payload);
    if (level === "error") {
      console.error(line);
    } else if (level === "warn") {
      console.warn(line);
    } else {
      console.info(line);
    }
  };

  const logger: Logger = {
    error: (message, meta) => write("error", message, meta),
    warn: (message, meta) => write("warn", message, meta),
    info: (message, meta) => write("info", message, meta),
    debug: (message, meta) => write("debug", message, meta),
    trace: (message, meta) => write("trace", message, meta),
    child(bindings) {
      return {
        error: (message, meta) => write("error", message, { ...bindings, ...meta }),
        warn: (message, meta) => write("warn", message, { ...bindings, ...meta }),
        info: (message, meta) => write("info", message, { ...bindings, ...meta }),
        debug: (message, meta) => write("debug", message, { ...bindings, ...meta }),
        trace: (message, meta) => write("trace", message, { ...bindings, ...meta }),
        child: (next) => logger.child({ ...bindings, ...next }),
      };
    },
  };
  return logger;
}

export const silentLogger: Logger = {
  error() {},
  warn() {},
  info() {},
  debug() {},
  trace() {},
  child() {
    return silentLogger;
  },
};
