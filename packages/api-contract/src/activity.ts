export type ActivityKind = "state" | "measurement" | "command" | "connection";

export type ActivityOrigin =
  | "homeserver"
  | "web"
  | "api"
  | "homekit"
  | "homebridge"
  | "iobroker"
  | "home-assistant"
  | "mcp"
  | "bridge";

export interface ActivityEntry {
  id: number;
  at: string;
  kind: ActivityKind;
  deviceId?: string;
  deviceName?: string;
  roomIds?: string[];
  capability?: string;
  capabilityKind?: string;
  value?: string | number | boolean;
  previous?: string | number | boolean;
  origin?: ActivityOrigin;
  originLabel?: string;
  status?: string;
}

export interface ActivityResponse {
  items: ActivityEntry[];
  total: number;
  counts: Record<ActivityKind, number>;
  histogram: { start: string; bucketMs: number; values: number[] };
  retentionHours: number;
  recordingSince?: string;
}
