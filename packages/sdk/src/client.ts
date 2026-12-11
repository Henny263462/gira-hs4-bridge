import type {
  ActivityKind,
  ActivityResponse,
  DeviceDto,
  DeviceStateDto,
  Diagnostics,
  FloorDto,
  HostResponse,
  InstanceRemoteInfo,
  InstanceResponse,
  InstanceWriteBody,
  IntegrationsResponse,
  RoomDto,
  StatusResponse,
  WsEvent,
} from "@gira-hs/api-contract";
import WebSocket, { type RawData } from "ws";

export interface GiraClientOptions {
  baseUrl: string;
  apiKey: string;
}

export class GiraApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "GiraApiError";
    this.status = status;
    this.code = code;
  }
}

export interface ActivityQuery {
  since?: string | Date;
  until?: string | Date;
  deviceId?: string;
  roomId?: string;
  q?: string;
  kinds?: ActivityKind[];
  before?: number;
  limit?: number;
  bucketMs?: number;
}

export type EventConnectionState = "open" | "closed";

export interface SubscribeOptions {
  reconnect?: boolean;
  onConnection?: (state: EventConnectionState) => void;
}

export interface GiraClient {
  status: { get(): Promise<StatusResponse> };
  host: { get(): Promise<HostResponse> };
  rooms: { list(): Promise<RoomDto[]> };
  floors: { list(): Promise<FloorDto[]> };
  devices: {
    list(): Promise<DeviceDto[]>;
    get(id: string): Promise<DeviceDto>;
    getState(id: string): Promise<DeviceStateDto>;
    states(): Promise<DeviceStateDto[]>;
    setCapability(
      deviceId: string,
      capabilityId: string,
      value: string | number | boolean,
    ): Promise<void>;
  };
  activity: { list(query?: ActivityQuery): Promise<ActivityResponse> };
  instance: {
    get(options?: { probe?: boolean }): Promise<InstanceResponse>;
    test(target: InstanceWriteBody): Promise<InstanceRemoteInfo>;
    set(target: InstanceWriteBody): Promise<InstanceResponse>;
  };
  integrations: { list(): Promise<IntegrationsResponse> };
  diagnostics: { get(): Promise<Diagnostics> };
  events: {
    subscribe(listener: (event: WsEvent) => void, options?: SubscribeOptions): () => void;
  };
}

const RECONNECT_MIN_MS = 1000;
const RECONNECT_MAX_MS = 30_000;

function rawText(data: RawData): string {
  if (Buffer.isBuffer(data)) return data.toString("utf8");
  if (Array.isArray(data)) return Buffer.concat(data).toString("utf8");
  return Buffer.from(new Uint8Array(data)).toString("utf8");
}

function activityParams(query: ActivityQuery): string {
  const params = new URLSearchParams();
  const time = (value: string | Date) => (value instanceof Date ? value.toISOString() : value);
  if (query.since) params.set("since", time(query.since));
  if (query.until) params.set("until", time(query.until));
  if (query.deviceId) params.set("deviceId", query.deviceId);
  if (query.roomId) params.set("roomId", query.roomId);
  if (query.q) params.set("q", query.q);
  if (query.kinds?.length) params.set("kinds", query.kinds.join(","));
  if (query.before !== undefined) params.set("before", String(query.before));
  if (query.limit !== undefined) params.set("limit", String(query.limit));
  if (query.bucketMs !== undefined) params.set("bucketMs", String(query.bucketMs));
  const text = params.toString();
  return text ? `?${text}` : "";
}

export function createGiraClient(options: GiraClientOptions): GiraClient {
  const baseUrl = options.baseUrl.replace(/\/+$/, "");
  const headers = {
    Authorization: `Bearer ${options.apiKey}`,
    "Content-Type": "application/json",
  };

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: { ...headers, ...Object.fromEntries(new Headers(init?.headers).entries()) },
    });
    const text = await response.text();
    let body: (T & { error?: { message?: string; code?: string } }) | undefined;
    try {
      body = text ? (JSON.parse(text) as typeof body) : undefined;
    } catch {
      body = undefined;
    }
    if (!response.ok) {
      throw new GiraApiError(
        body?.error?.message ?? `${response.status} ${response.statusText}`.trim(),
        response.status,
        body?.error?.code,
      );
    }
    return body as T;
  }

  const json = (method: string, body: unknown): RequestInit => ({
    method,
    body: JSON.stringify(body),
  });

  return {
    status: { get: () => request<StatusResponse>("/api/v1/status") },
    host: { get: () => request<HostResponse>("/api/v1/host") },
    rooms: { list: () => request<RoomDto[]>("/api/v1/rooms") },
    floors: { list: () => request<FloorDto[]>("/api/v1/floors") },
    devices: {
      list: () => request<DeviceDto[]>("/api/v1/devices"),
      get: (id) => request<DeviceDto>(`/api/v1/devices/${encodeURIComponent(id)}`),
      getState: (id) => request<DeviceStateDto>(`/api/v1/devices/${encodeURIComponent(id)}/state`),
      states: () => request<DeviceStateDto[]>("/api/v1/states"),
      async setCapability(deviceId, capabilityId, value) {
        await request(
          `/api/v1/devices/${encodeURIComponent(deviceId)}/capabilities/${encodeURIComponent(capabilityId)}`,
          json("PUT", { value }),
        );
      },
    },
    activity: {
      list: (query = {}) => request<ActivityResponse>(`/api/v1/activity${activityParams(query)}`),
    },
    instance: {
      get: ({ probe = true } = {}) =>
        request<InstanceResponse>(`/api/v1/instance${probe ? "" : "?probe=0"}`),
      test: (target) => request<InstanceRemoteInfo>("/api/v1/instance/test", json("POST", target)),
      set: (target) => request<InstanceResponse>("/api/v1/instance", json("PUT", target)),
    },
    integrations: { list: () => request<IntegrationsResponse>("/api/v1/integrations") },
    diagnostics: { get: () => request<Diagnostics>("/api/v1/diagnostics") },
    events: {
      subscribe(listener, { reconnect = true, onConnection } = {}) {
        const wsUrl = `${baseUrl.replace(/^http/, "ws")}/api/v1/ws`;
        let socket: WebSocket | undefined;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let delay = RECONNECT_MIN_MS;
        let stopped = false;

        const connect = () => {
          const current = new WebSocket(wsUrl, {
            headers: { Authorization: headers.Authorization },
          });
          socket = current;
          current.on("error", () => undefined);
          current.on("open", () => {
            delay = RECONNECT_MIN_MS;
            onConnection?.("open");
          });
          current.on("message", (data) => {
            let event: WsEvent;
            try {
              event = JSON.parse(rawText(data)) as WsEvent;
            } catch {
              return;
            }
            listener(event);
          });
          current.on("close", () => {
            if (socket !== current) return;
            onConnection?.("closed");
            if (stopped || !reconnect) return;
            timer = setTimeout(connect, delay);
            timer.unref?.();
            delay = Math.min(delay * 2, RECONNECT_MAX_MS);
          });
        };

        connect();
        return () => {
          stopped = true;
          if (timer) clearTimeout(timer);
          const current = socket;
          socket = undefined;
          current?.close();
        };
      },
    },
  };
}
