import type { WsEvent } from "@gira-hs/api-contract";
import type { GiraRuntime } from "@gira-hs/runtime";
import { findCapabilityByKo } from "./devices.ts";

export function toWsEvent(
  id: string,
  event: { type: string } & Record<string, unknown>,
  runtime?: GiraRuntime,
): WsEvent[] {
  if (event.type === "status") {
    return [
      {
        type: "connection",
        payload: { status: event.status as never, connectionId: id },
      },
    ];
  }
  if (event.type === "state") {
    const events: WsEvent[] = [
      {
        type: "state",
        payload: {
          ko: String(event.ko),
          value: event.value as string | number,
          source: event.source === "live" ? "live" : "scan",
          generation: typeof event.generation === "number" ? event.generation : undefined,
        },
      },
    ];
    const matched = findCapabilityByKo(runtime, String(event.ko));
    if (matched) {
      events.push({
        type: "capability",
        payload: {
          deviceId: matched.device.id,
          capability: matched.capability.id,
          kind: matched.capability.kind,
          value: event.value as string | number,
          source: event.source === "live" ? "live" : "scan",
        },
      });
    }
    return events;
  }
  if (event.type === "visibility") {
    return [
      {
        type: "device-visibility",
        payload: { id: String(event.id), excluded: Boolean(event.excluded) },
      },
    ];
  }
  if (event.type === "project") {
    const project = event.project as { projectId?: string } | undefined;
    return [{ type: "project", payload: { projectId: project?.projectId ?? "" } }];
  }
  if (event.type === "ready") {
    return [{ type: "discovery", payload: { phase: "ready" } }];
  }
  if (event.type === "error") {
    return [
      {
        type: "discovery",
        payload: {
          phase: "error",
          message: typeof event.message === "string" ? event.message : "",
        },
      },
    ];
  }
  return [];
}
