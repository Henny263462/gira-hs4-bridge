import type {
  DeviceDto,
  DeviceStateDto,
  Diagnostics,
  HostResponse,
  IntegrationsResponse,
  RoomDto,
  StatusResponse,
  WsEvent,
} from "@gira-hs/api-contract";
import WebSocket from "ws";

export interface GiraClientOptions {
  baseUrl: string;
  apiKey: string;
}

export interface GiraClient {
  status: { get(): Promise<StatusResponse> };
  host: { get(): Promise<HostResponse> };
  rooms: { list(): Promise<RoomDto[]> };
  devices: {
    list(): Promise<DeviceDto[]>;
    get(id: string): Promise<DeviceDto>;
    getState(id: string): Promise<DeviceStateDto>;
    setCapability(
      deviceId: string,
      capabilityId: string,
      value: string | number | boolean,
    ): Promise<void>;
  };
  integrations: { list(): Promise<IntegrationsResponse> };
  diagnostics: { get(): Promise<Diagnostics> };
  events: { subscribe(listener: (event: WsEvent) => void): () => void };
}

export function createGiraClient(options: GiraClientOptions): GiraClient {
  const baseUrl = options.baseUrl.replace(/\/$/, "");
  const headers = {
    Authorization: `Bearer ${options.apiKey}`,
    "Content-Type": "application/json",
  };

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: { ...headers, ...Object.fromEntries(new Headers(init?.headers).entries()) },
    });
    const body = (await response.json()) as T & { error?: { message?: string; code?: string } };
    if (!response.ok) {
      throw new Error(body.error?.message ?? `${response.status} ${response.statusText}`);
    }
    return body;
  }

  return {
    status: { get: () => request<StatusResponse>("/api/v1/status") },
    host: { get: () => request<HostResponse>("/api/v1/host") },
    rooms: { list: () => request<RoomDto[]>("/api/v1/rooms") },
    devices: {
      list: () => request<DeviceDto[]>("/api/v1/devices"),
      get: (id) => request<DeviceDto>(`/api/v1/devices/${encodeURIComponent(id)}`),
      getState: (id) => request<DeviceStateDto>(`/api/v1/devices/${encodeURIComponent(id)}/state`),
      async setCapability(deviceId, capabilityId, value) {
        await request(
          `/api/v1/devices/${encodeURIComponent(deviceId)}/capabilities/${encodeURIComponent(capabilityId)}`,
          {
            method: "PUT",
            body: JSON.stringify({ value }),
          },
        );
      },
    },
    integrations: { list: () => request<IntegrationsResponse>("/api/v1/integrations") },
    diagnostics: { get: () => request<Diagnostics>("/api/v1/diagnostics") },
    events: {
      subscribe(listener) {
        const wsUrl = `${baseUrl.replace(/^http/, "ws")}/api/v1/ws`;
        const socket = new WebSocket(wsUrl, { headers: { Authorization: headers.Authorization } });
        socket.on("error", () => undefined);
        socket.on("message", (data) => {
          const buffer = Buffer.isBuffer(data)
            ? data
            : Array.isArray(data)
              ? Buffer.concat(data)
              : Buffer.from(data as ArrayBuffer);
          listener(JSON.parse(buffer.toString("utf8")) as WsEvent);
        });
        return () => {
          socket.close();
        };
      },
    },
  };
}
