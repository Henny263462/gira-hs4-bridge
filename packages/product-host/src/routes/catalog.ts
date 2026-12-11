import { API_PREFIX, API_VERSION, OPENAPI_DOCUMENT } from "@gira-hs/api-contract";
import { deny, type App, type AppContext } from "../app-context.ts";
import { hasScope } from "../auth/scopes.ts";
import { toFloorDto, toRoomDto } from "../devices.ts";
import { buildHostResponse } from "../integrations/registry.ts";
import { jsonSafe } from "../json.ts";

export function registerCatalogRoutes(app: App, ctx: AppContext): void {
  const { bridge, distribution, instanceMode, version, managementEnabled, registry } = ctx;

  const hostPayload = () =>
    buildHostResponse({
      distribution,
      version,
      managementEnabled,
      registry,
      instanceMode,
    });

  app.get(`${API_PREFIX}/status`, (c) => {
    const runtime = bridge.primary();
    return c.json({
      status: runtime?.status ?? "disconnected",
      apiVersion: API_VERSION,
      primaryConnectionId: bridge.primaryId,
      distribution,
      hostMode: distribution,
      instanceMode,
      lastError: runtime?.status === "ready" ? undefined : runtime?.lastError,
    });
  });

  app.get(`${API_PREFIX}/host`, (c) => {
    if (!hasScope(c.get("principal"), "integrations:read")) {
      return deny(c);
    }
    return c.json(hostPayload());
  });

  app.get(`${API_PREFIX}/openapi.json`, (c) => c.json(OPENAPI_DOCUMENT));

  app.get(`${API_PREFIX}/project`, (c) => c.json(jsonSafe(bridge.primary()?.project ?? null)));

  app.get(`${API_PREFIX}/rooms`, (c) => {
    if (!hasScope(c.get("principal"), "rooms:read")) {
      return deny(c);
    }
    return c.json(jsonSafe(toRoomDto(bridge.primary())));
  });

  app.get(`${API_PREFIX}/floors`, (c) => {
    if (!hasScope(c.get("principal"), "rooms:read")) {
      return deny(c);
    }
    return c.json(jsonSafe(toFloorDto(bridge.primary())));
  });

  app.get(`${API_PREFIX}/datapoints`, (c) => {
    if (!hasScope(c.get("principal"), "diagnostics:read")) {
      return deny(c);
    }
    return c.json(jsonSafe(bridge.primary()?.project?.datapoints ?? []));
  });

  app.get(`${API_PREFIX}/diagnostics`, (c) => {
    if (!hasScope(c.get("principal"), "diagnostics:read")) {
      return deny(c);
    }
    return c.json(bridge.primary()?.diagnostics() ?? { status: "disconnected" });
  });
}
