import { API_PREFIX, type ApiKeyScope } from "@gira-hs/api-contract";
import type { FileStores } from "./persistence/stores.ts";

/**
 * Every distribution (standalone, Homebridge, Home Assistant, ioBroker) runs
 * the same host in one of two roles:
 *
 * - **server**: talks to the HomeServer itself and owns devices, history, keys.
 * - **client**: hosts its own web UI and login, but forwards the device API and
 *   live events to another bridge instance (the server) with an API key.
 */
export type InstanceMode = "server" | "client";

export interface RemoteTarget {
  url: string;
  apiKey: string;
}

export interface RemoteSettings {
  url?: string;
  apiKey?: string;
}

export interface RemoteProbe {
  ok: boolean;
  distribution?: string;
  version?: string;
  deviceCount?: number;
  status?: string;
  /** Scopes are not exposed by the API; admin is detected by probing. */
  admin?: boolean;
  error?: string;
}

/** API paths a client answers itself; everything else under /api/v1 is forwarded. */
const LOCAL_PATHS = [
  `${API_PREFIX}/auth/`,
  `${API_PREFIX}/host`,
  `${API_PREFIX}/instance`,
  `${API_PREFIX}/settings`,
  `${API_PREFIX}/diagnostics/system`,
  `${API_PREFIX}/diagnostics/logs`,
  `${API_PREFIX}/integrations`,
  // Keys for this instance authenticate here; the server key stays private.
  `${API_PREFIX}/api-keys`,
  `${API_PREFIX}/mcp`,
  `${API_PREFIX}/sdk`,
  `${API_PREFIX}/openapi.json`,
];

export function isLocalPath(path: string): boolean {
  return LOCAL_PATHS.some((prefix) => path === prefix || path.startsWith(prefix));
}

export function normalizeRemoteUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, "");
  const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Use an http:// or https:// address");
  }
  return url.origin;
}

/** Resolves the client's server target from the platform config or the saved config. */
export class InstanceControl {
  private cached: RemoteTarget | undefined;
  private readonly listeners = new Set<(target: RemoteTarget | undefined) => void>();

  constructor(
    readonly mode: InstanceMode,
    private readonly stores: FileStores,
    /** Values from the platform config (Homebridge config.json, add-on options …). */
    private readonly platform: RemoteSettings = {},
  ) {}

  /** Where the current target comes from. Platform values cannot be changed in the UI. */
  get source(): "platform" | "config" {
    return this.platform.url && this.platform.apiKey ? "platform" : "config";
  }

  target(): RemoteTarget | undefined {
    return this.mode === "client" ? this.cached : undefined;
  }

  async load(): Promise<RemoteTarget | undefined> {
    if (this.mode !== "client") return undefined;
    const config = await this.stores.config.load();
    const secrets = await this.stores.secrets.load();
    const url = this.platform.url || config.instance?.remoteUrl;
    const apiKey = this.platform.apiKey || secrets.remoteApiKey;
    this.cached = url && apiKey ? { url: normalizeRemoteUrl(url), apiKey } : undefined;
    return this.cached;
  }

  async save(settings: RemoteSettings): Promise<RemoteTarget> {
    const config = await this.stores.config.load();
    const secrets = await this.stores.secrets.load();
    const url = normalizeRemoteUrl(settings.url ?? config.instance?.remoteUrl ?? "");
    const apiKey = settings.apiKey || secrets.remoteApiKey;
    if (!apiKey) throw new Error("API key is required");
    await this.stores.config.save({
      ...config,
      instance: { ...config.instance, remoteUrl: url },
    });
    await this.stores.secrets.save({ ...secrets, remoteApiKey: apiKey });
    this.cached = { url, apiKey };
    for (const listener of this.listeners) listener(this.cached);
    return this.cached;
  }

  onChange(listener: (target: RemoteTarget | undefined) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

/** Check that a server instance answers and the key can at least read devices. */
export async function probeRemote(target: RemoteTarget, timeoutMs = 8000): Promise<RemoteProbe> {
  const headers = { Authorization: `Bearer ${target.apiKey}` };
  const get = (path: string) =>
    fetch(`${target.url}${path}`, { headers, signal: AbortSignal.timeout(timeoutMs) });
  try {
    const devices = await get(`${API_PREFIX}/devices`);
    if (devices.status === 401) return { ok: false, error: "The API key is not valid" };
    if (devices.status === 403) {
      return { ok: false, error: "The API key may not read devices" };
    }
    if (!devices.ok) return { ok: false, error: `Server answered HTTP ${devices.status}` };
    const list = (await devices.json()) as unknown[];
    const [status, host, keys] = await Promise.all([
      get(`${API_PREFIX}/status`).then((r) => (r.ok ? r.json() : undefined)),
      get(`${API_PREFIX}/host`).then((r) => (r.ok ? r.json() : undefined)),
      get(`${API_PREFIX}/api-keys`).then((r) => r.status),
    ]);
    const hostBody = host as { distribution?: string; version?: string } | undefined;
    return {
      ok: true,
      deviceCount: Array.isArray(list) ? list.length : undefined,
      status: (status as { status?: string } | undefined)?.status,
      distribution: hostBody?.distribution,
      version: hostBody?.version,
      admin: keys === 200,
    };
  } catch (error) {
    const reason =
      error instanceof Error && error.name === "TimeoutError"
        ? "timed out"
        : error instanceof Error
          ? ((error.cause as Error | undefined)?.message ?? error.message)
          : "unreachable";
    return { ok: false, error: `Cannot reach ${target.url} (${reason})` };
  }
}

const HOP_HEADERS = new Set(["content-type", "content-disposition", "cache-control"]);

/** Forward one API request to the server instance with the client's API key. */
export async function forwardRequest(
  request: Request,
  path: string,
  target: RemoteTarget,
): Promise<Response> {
  const incoming = new URL(request.url);
  const url = `${target.url}${path}${incoming.search}`;
  const headers = new Headers({ Authorization: `Bearer ${target.apiKey}` });
  const type = request.headers.get("content-type");
  if (type) headers.set("content-type", type);
  const method = request.method.toUpperCase();
  const body = method === "GET" || method === "HEAD" ? undefined : await request.arrayBuffer();
  const response = await fetch(url, {
    method,
    headers,
    body,
    signal: AbortSignal.timeout(20_000),
  });
  const out = new Headers();
  response.headers.forEach((value, key) => {
    if (HOP_HEADERS.has(key.toLowerCase())) out.set(key, value);
  });
  return new Response(await response.arrayBuffer(), { status: response.status, headers: out });
}

export function remoteWsUrl(target: RemoteTarget): string {
  return `${target.url.replace(/^http/, "ws")}${API_PREFIX}/ws`;
}

/** Scope a local principal needs before a request is forwarded with the server key. */
export function forwardScope(method: string, path: string): ApiKeyScope {
  const read = method === "GET" || method === "HEAD";
  const rest = path.slice(API_PREFIX.length);
  if (/^\/devices\/[^/]+\/capabilities\//.test(rest) || rest.startsWith("/scenes/")) {
    return read ? "devices:read" : "devices:write";
  }
  if (!read) return "admin";
  if (/^\/(rooms|floors)/.test(rest)) return "rooms:read";
  if (/^\/(diagnostics|connections)/.test(rest)) return "diagnostics:read";
  return "devices:read";
}
