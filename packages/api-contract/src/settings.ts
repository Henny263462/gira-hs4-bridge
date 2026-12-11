import type { HostDistribution } from "./instance.ts";

export type NetworkValueSource = "option" | "env" | "config" | "default";

export interface SettingsResponse {
  network: {
    bind: string;
    port: number;
    activeBind: string;
    activePort: number;
    sources: { bind: NetworkValueSource; port: NetworkValueSource };
    lanAddresses: string[];
    lastError?: string;
  };
  mcp: { enabled: boolean };
  server: {
    version: string;
    distribution: HostDistribution;
    startedAt: string;
    nodeVersion: string;
    platform: string;
    dataDir?: string;
  };
}

export interface SettingsWriteBody {
  network?: { bind: string; port: number };
  mcp?: { enabled: boolean };
}

export interface DiagnosticsLogEntry {
  id: number;
  time: string;
  level: "error" | "warn" | "info";
  message: string;
  meta?: Record<string, unknown>;
}

export interface DiagnosticsLogsResponse {
  items: DiagnosticsLogEntry[];
  counts: Record<DiagnosticsLogEntry["level"], number>;
}

export interface SystemDiagnosticsResponse {
  now: string;
  process: {
    startedAt: string;
    uptimeSeconds: number;
    pid: number;
    nodeVersion: string;
    platform: string;
    arch: string;
    memory: { rss: number; heapUsed: number; heapTotal: number };
    cpuPercent: number;
    eventLoopLagMs: number;
  };
  server: {
    version: string;
    distribution: HostDistribution;
    bind: string;
    port: number;
    loopbackOnly: boolean;
    webSocketClients: number;
    mcpEnabled: boolean;
  };
  connection?: {
    id: string;
    name?: string;
    host: string;
    port: number;
    tlsPinned: boolean;
  };
}
