import type { ConnectionStatus, KoValue, Logger, Project } from "@gira-hs/model";

export type RuntimeEvent =
  | { type: "status"; status: ConnectionStatus }
  | { type: "session"; projectId: string }
  | { type: "project"; project: Project }
  | {
      type: "state";
      ko: string;
      value: KoValue;
      source: "scan" | "live";
      generation?: number;
    }
  | { type: "ready" }
  | { type: "error"; message: string }
  | {
      type: "write";
      deviceId: string;
      capabilityId: string;
      kind: string;
      value: string | number | boolean;
      origin?: string;
      originLabel?: string;
    };

export interface RuntimeOptions {
  logger?: Logger;
  autoReconnect?: boolean;
  scanTimeoutMs?: number;
}
