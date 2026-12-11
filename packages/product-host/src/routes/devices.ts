import { z } from "zod";
import { API_PREFIX } from "@gira-hs/api-contract";
import { isGiraError, toErrorBody } from "@gira-hs/model";
import { deny, type App, type AppContext } from "../app-context.ts";
import { hasScope } from "../auth/scopes.ts";
import { capabilityState, toDeviceDto, toDeviceStateDto } from "../devices.ts";
import { jsonSafe } from "../json.ts";

const writeSchema = z.object({
  value: z.union([z.string(), z.number(), z.boolean()]),
});

export function registerDeviceRoutes(app: App, ctx: AppContext): void {
  const { bridge, stores, registry } = ctx;
  const { restartIntegration } = ctx.options;

  app.get(`${API_PREFIX}/devices`, (c) => {
    if (!hasScope(c.get("principal"), "devices:read")) {
      return deny(c);
    }
    const runtime = bridge.primary();
    const includeExcluded =
      c.req.query("include") === "excluded" && hasScope(c.get("principal"), "admin");
    const source = includeExcluded ? (runtime?.allDevices ?? []) : (runtime?.devices ?? []);
    const devices = source.map((device) => ({
      ...toDeviceDto(runtime, device),
      ...(includeExcluded && runtime?.isExcluded(device.id) ? { excluded: true } : {}),
      state: runtime ? capabilityState(runtime, device) : {},
    }));
    return c.json(jsonSafe(devices));
  });

  app.put(`${API_PREFIX}/devices/:id/visibility`, async (c) => {
    if (!hasScope(c.get("principal"), "admin")) {
      return deny(c);
    }
    const parsed = z.object({ excluded: z.boolean() }).safeParse(await c.req.json());
    if (!parsed.success) {
      return c.json({ error: { code: "WriteRejectedError", message: "Invalid body" } }, 400);
    }
    const id = c.req.param("id");
    const config = await stores.config.load();
    const next = new Set(config.excludedDevices ?? []);
    if (parsed.data.excluded) next.add(id);
    else next.delete(id);
    await stores.config.save({ ...config, excludedDevices: [...next] });
    bridge.setExcluded(next);
    bridge.emit("event", "primary", { type: "visibility", id, excluded: parsed.data.excluded });
    for (const item of registry.list()) {
      if (item.connection === "embedded" && item.status === "active") {
        await restartIntegration?.(item.id).catch(() => undefined);
      }
    }
    return c.json({ ok: true, id, excluded: parsed.data.excluded });
  });

  app.get(`${API_PREFIX}/devices/:id`, (c) => {
    if (!hasScope(c.get("principal"), "devices:read")) {
      return deny(c);
    }
    const runtime = bridge.primary();
    const device = runtime?.devices.find((item) => item.id === c.req.param("id"));
    if (!device) {
      return c.json({ error: { code: "DiscoveryError", message: "Device not found" } }, 404);
    }
    return c.json(
      jsonSafe({
        ...toDeviceDto(runtime, device),
        state: runtime ? capabilityState(runtime, device) : {},
        placements: (runtime?.project?.placements ?? [])
          .filter((item) => item.deviceId === device.id)
          .map((item) => ({
            id: item.id,
            roomId: item.roomId,
            label: item.label,
          })),
      }),
    );
  });

  app.get(`${API_PREFIX}/states`, (c) => {
    if (!hasScope(c.get("principal"), "devices:read")) {
      return deny(c);
    }
    const runtime = bridge.primary();
    if (!runtime) {
      return c.json([]);
    }
    return c.json(jsonSafe(runtime.devices.map((device) => toDeviceStateDto(runtime, device))));
  });

  app.get(`${API_PREFIX}/devices/:id/state`, (c) => {
    if (!hasScope(c.get("principal"), "devices:read")) {
      return deny(c);
    }
    const runtime = bridge.primary();
    const device = runtime?.devices.find((item) => item.id === c.req.param("id"));
    if (!runtime || !device) {
      return c.json({ error: { code: "DiscoveryError", message: "Device not found" } }, 404);
    }
    return c.json(toDeviceStateDto(runtime, device));
  });

  app.post(`${API_PREFIX}/discovery/rescan`, async (c) => {
    if (!hasScope(c.get("principal"), "devices:write")) {
      return deny(c);
    }
    const runtime = bridge.primary();
    if (!runtime) {
      return c.json(
        { error: { code: "ConnectionError", message: "No HomeServer connected" } },
        409,
      );
    }
    try {
      await runtime.rescan();
      return c.json({ ok: true, status: runtime.status });
    } catch (error) {
      const body = toErrorBody(error);
      return c.json(body, isGiraError(error) ? 400 : 500);
    }
  });

  app.put(`${API_PREFIX}/devices/:id/capabilities/:capability`, async (c) => {
    if (!hasScope(c.get("principal"), "devices:write")) {
      return deny(c);
    }
    const runtime = bridge.primary();
    if (!runtime) {
      return c.json(
        { error: { code: "ConnectionError", message: "No HomeServer connected" } },
        409,
      );
    }
    const parsed = writeSchema.safeParse(await c.req.json());
    if (!parsed.success) {
      return c.json({ error: { code: "WriteRejectedError", message: "Invalid body" } }, 400);
    }
    try {
      const principal = c.get("principal");
      const origin =
        principal?.kind === "service"
          ? {
              origin: "api",
              label: (await stores.apiKeys.load()).keys.find((key) => key.id === principal.tokenId)
                ?.name,
            }
          : { origin: "web" };
      await runtime.setCapability(
        c.req.param("id"),
        c.req.param("capability"),
        parsed.data.value,
        origin,
      );
      return c.json({ ok: true });
    } catch (error) {
      return c.json(toErrorBody(error), 400);
    }
  });
}
