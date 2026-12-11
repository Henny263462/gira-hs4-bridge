export type Tone = "ok" | "warn" | "danger" | "idle" | "info";

export interface Point {
  t: number;
  v: number;
}

export interface Check {
  key: string;
  label: string;
  tone: Tone;
  detail: string;
  href?: string;
  jump?: boolean;
}

export interface HomeServerDiagnostics {
  status?: string;
  lastError?: string;
  lastScanAt?: string;
  deviceCount?: number;
  roomCount?: number;
  unknownTemplateCount?: number;
  unresolvedConnectCount?: number;
  datapointCount?: number;
}

export interface SystemInfo {
  connection?: { host: string; tlsPinned: boolean } | null;
  server: { loopbackOnly: boolean; bind: string; port: number };
  process: { eventLoopLagMs: number };
}

export interface LogCounts {
  error: number;
  warn: number;
}

const HISTORY = 60;

export function pushPoint(list: Point[], v: number, t: number): Point[] {
  const next = [...list, { t, v }];
  return next.length > HISTORY ? next.slice(next.length - HISTORY) : next;
}

export function bytes(n: number): string {
  if (!Number.isFinite(n)) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${n.toFixed(i >= 2 ? 1 : 0)} ${units[i]}`;
}

export function duration(seconds: number): string {
  if (!Number.isFinite(seconds)) return "—";
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s}s`;
  return `${s}s`;
}

export function ago(iso: string | undefined | null, now: number): string {
  if (!iso) return "never";
  const diff = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  if (diff < 5) return "just now";
  return `${duration(diff)} ago`;
}

export function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function metaText(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

export function toneLabel(tone: Tone): string {
  if (tone === "ok") return "Operational";
  if (tone === "warn") return "Warning";
  if (tone === "danger") return "Problem";
  return "Info";
}

function connectionCheck(
  d: HomeServerDiagnostics,
  system: SystemInfo | null,
  configured: boolean,
): Check {
  const status = d.status ?? "disconnected";
  return {
    key: "connection",
    label: "HomeServer connection",
    tone: !configured
      ? "warn"
      : status === "ready"
        ? "ok"
        : status === "error" || status === "disconnected"
          ? "danger"
          : "warn",
    detail: !configured
      ? "No HomeServer configured yet — add a connection"
      : status === "ready"
        ? `Connected${system?.connection ? ` to ${system.connection.host}` : ""}`
        : (d.lastError ?? `Status: ${status}`),
    href: !configured ? "/welcome" : status === "ready" ? undefined : "/connections",
  };
}

function projectChecks(d: HomeServerDiagnostics, now: number): Check[] {
  const status = d.status ?? "disconnected";
  const unknown = d.unknownTemplateCount ?? 0;
  const unresolved = d.unresolvedConnectCount ?? 0;
  return [
    {
      key: "scan",
      label: "Project scan",
      tone: d.lastScanAt ? "ok" : status === "ready" ? "warn" : "idle",
      detail: d.lastScanAt
        ? `${d.deviceCount ?? 0} devices in ${d.roomCount ?? 0} rooms · scanned ${ago(d.lastScanAt, now)}`
        : "No project loaded yet",
    },
    {
      key: "templates",
      label: "Device templates",
      tone: unknown === 0 ? "ok" : "warn",
      detail:
        unknown === 0
          ? "All devices use a known template"
          : `${d.unknownTemplateCount} devices use an unknown template and may be incomplete`,
      href: unknown > 0 ? "/devices" : undefined,
    },
    {
      key: "connects",
      label: "Datapoint links",
      tone: unresolved === 0 ? "ok" : "warn",
      detail:
        unresolved === 0
          ? `${d.datapointCount ?? 0} datapoints resolved`
          : `${d.unresolvedConnectCount} links could not be resolved`,
    },
  ];
}

function systemChecks(system: SystemInfo | null): Check[] {
  const out: Check[] = [];
  if (system?.connection) {
    out.push({
      key: "tls",
      label: "TLS certificate",
      tone: system.connection.tlsPinned ? "ok" : "warn",
      detail: system.connection.tlsPinned
        ? "Fingerprint pinned — man-in-the-middle protected"
        : "Certificate not pinned — re-save the connection to pin it",
      href: system.connection.tlsPinned ? undefined : "/connections",
    });
  }
  if (system) {
    const lag = system.process.eventLoopLagMs;
    out.push({
      key: "network",
      label: "Network exposure",
      tone: system.server.loopbackOnly ? "ok" : "info",
      detail: system.server.loopbackOnly
        ? `Only this computer (${system.server.bind}:${system.server.port})`
        : `Reachable in your network on port ${system.server.port} — login required`,
      href: "/settings",
    });
    out.push({
      key: "loop",
      label: "Server responsiveness",
      tone: lag < 50 ? "ok" : lag < 200 ? "warn" : "danger",
      detail: `Event loop delay ${lag} ms`,
    });
  }
  return out;
}

function errorsCheck(counts: LogCounts): Check {
  return {
    key: "errors",
    label: "Recent errors",
    tone: counts.error > 0 ? "danger" : counts.warn > 0 ? "warn" : "ok",
    detail:
      counts.error + counts.warn === 0
        ? "No warnings or errors since start"
        : `${counts.error} errors · ${counts.warn} warnings in the log`,
    jump: counts.error + counts.warn > 0,
  };
}

export function buildChecks(
  d: HomeServerDiagnostics,
  system: SystemInfo | null,
  counts: LogCounts,
  configured: boolean,
  now: number,
): Check[] {
  return [
    connectionCheck(d, system, configured),
    ...projectChecks(d, now),
    ...systemChecks(system),
    errorsCheck(counts),
  ];
}
