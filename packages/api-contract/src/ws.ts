import type { ConnectionStatus, DesignSource, SemanticType } from "@gira-hs/model";
import type { ActivityEntry } from "./activity.ts";
import type { IntegrationConnection, IntegrationLifecycle } from "./host.ts";
import type { HostDistribution } from "./instance.ts";

export type WsEvent =
  | { type: "connection"; payload: { status: ConnectionStatus; connectionId?: string } }
  | {
      type: "state";
      payload: { ko: string; value: string | number; source: "scan" | "live"; generation?: number };
    }
  | {
      type: "capability";
      payload: {
        deviceId: string;
        capability: string;
        kind: string;
        value: string | number;
        source: "scan" | "live";
      };
    }
  | { type: "device"; payload: { id: string; name: string; semanticType: SemanticType } }
  | { type: "project"; payload: { projectId: string } }
  | {
      type: "discovery";
      payload: { phase: "scanning" | "ready" | "error"; message?: string };
    }
  | {
      type: "diagnostics";
      payload: {
        status: ConnectionStatus;
        designId?: string;
        designSource?: DesignSource;
        projectId?: string;
      };
    }
  | { type: "host"; payload: { distribution: HostDistribution; version: string } }
  | {
      type: "integration";
      payload: {
        id: string;
        status: IntegrationLifecycle;
        connection: IntegrationConnection;
      };
    }
  | { type: "api-key"; payload: { action: "created" | "revoked" | "updated"; id: string } }
  | { type: "activity"; payload: ActivityEntry }
  | { type: "device-visibility"; payload: { id: string; excluded: boolean } };
