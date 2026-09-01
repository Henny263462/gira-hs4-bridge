import { existsSync } from "node:fs";
import { join } from "node:path";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import { API_PREFIX, API_VERSION } from "@gira-hs/api-contract";
import { isGiraError, toErrorBody } from "@gira-hs/model";
import type { BridgeManager } from "./bridge.ts";
import type { FileStores, StoredConnection } from "./stores.ts";

const writeSchema = z.object({
  value: z.union([z.string(), z.number(), z.boolean()]),
});

const connectionSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().min(1),
  host: z.string().min(1),
  port: z.number().int().min(1).default(443),
  username: z.string().min(1),
  password: z.string().min(1),
  tls: z.object({
    fingerprintSha256: z.string().optional(),
    caPem: z.string().optional(),
  }),
  rest: z.object({ enabled: z.boolean(), clientId: z.string().optional() }).optional(),
  primary: z.boolean().optional(),
});

export interface AppOptions {
  bridge: BridgeManager;
  stores: FileStores;
  webDir?: string;
  accessToken?: string;
  bind: string;
}

function requireRuntime(bridge: BridgeManager) {
  const runtime = bridge.primary();
  if (!runtime) {
    return undefined;
  }
  return runtime;
}

export function createApp(options: AppOptions): Hono {
  const app = new Hono();
  const { bridge, stores, webDir, accessToken, bind } = options;
  const loopback = bind === "127.0.0.1" || bind === "localhost" || bind === "::1";

  app.use("*", cors());
  app.use("/api/*", async (c, next) => {
    if (!loopback) {
      if (!accessToken) {
        return c.json(
          {
            error: {
              code: "AuthenticationError",
              message: "External bind requires GIRA_HS_ACCESS_TOKEN",
            },
          },
          403,
        );
      }
      const header = c.req.header("authorization");
      if (header !== `Bearer ${accessToken}`) {
        return c.json(
          { error: { code: "AuthenticationError", message: "Invalid access token" } },
          401,
        );
      }
    }
    await next();
  });

  app.get(`${API_PREFIX}/status`, (c) => {
    const runtime = requireRuntime(bridge);
    return c.json({
      status: runtime?.status ?? "disconnected",
      apiVersion: API_VERSION,
      primaryConnectionId: bridge.primaryId,
    });
  });

  app.get(`${API_PREFIX}/project`, (c) => {
    const runtime = requireRuntime(bridge);
    return c.json(runtime?.project ?? null);
  });

  app.get(`${API_PREFIX}/rooms`, (c) => c.json(requireRuntime(bridge)?.rooms ?? []));

  app.get(`${API_PREFIX}/devices`, (c) => {
    const runtime = requireRuntime(bridge);
    const devices = (runtime?.devices ?? []).map((device) => ({
      ...device,
      roomIds:
        runtime?.project?.placements
          .filter((item) => item.deviceId === device.id)
          .map((item) => item.roomId) ?? [],
      state: runtime?.getState(device.id) ?? {},
    }));
    return c.json(devices);
  });

  app.get(`${API_PREFIX}/devices/:id`, (c) => {
    const runtime = requireRuntime(bridge);
    const device = runtime?.devices.find((item) => item.id === c.req.param("id"));
    if (!device) {
      return c.json({ error: { code: "DiscoveryError", message: "Device not found" } }, 404);
    }
    return c.json({
      ...device,
      state: runtime?.getState(device.id) ?? {},
      placements: runtime?.project?.placements.filter((item) => item.deviceId === device.id) ?? [],
    });
  });

  app.get(`${API_PREFIX}/datapoints`, (c) =>
    c.json(requireRuntime(bridge)?.project?.datapoints ?? []),
  );

  app.post(`${API_PREFIX}/discovery/rescan`, async (c) => {
    const runtime = requireRuntime(bridge);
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
    const runtime = requireRuntime(bridge);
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
      await runtime.setCapability(c.req.param("id"), c.req.param("capability"), parsed.data.value);
      return c.json({ ok: true });
    } catch (error) {
      return c.json(toErrorBody(error), 400);
    }
  });

  app.get(`${API_PREFIX}/diagnostics`, (c) =>
    c.json(requireRuntime(bridge)?.diagnostics() ?? { status: "disconnected" }),
  );

  app.get(`${API_PREFIX}/connections`, async (c) => {
    const config = await stores.loadConfig();
    return c.json(config.connections);
  });

  app.put(`${API_PREFIX}/connections`, async (c) => {
    const parsed = connectionSchema.safeParse(await c.req.json());
    if (!parsed.success) {
      return c.json({ error: { code: "WriteRejectedError", message: "Invalid connection" } }, 400);
    }
    const id = parsed.data.id ?? crypto.randomUUID();
    const stored: StoredConnection = {
      id,
      name: parsed.data.name,
      host: parsed.data.host,
      port: parsed.data.port,
      username: parsed.data.username,
      tls: parsed.data.tls,
      rest: parsed.data.rest,
      primary: parsed.data.primary,
    };
    const config = await stores.loadConfig();
    const next = config.connections.filter((item) => item.id !== id);
    next.push(stored);
    const secrets = await stores.loadSecrets();
    secrets.passwords[id] = parsed.data.password;
    await stores.saveSecrets(secrets);
    await stores.saveConfig({
      ...config,
      connections: next,
      primaryId: parsed.data.primary || !config.primaryId ? id : config.primaryId,
    });
    try {
      await bridge.upsert(await stores.toRuntimeConfig(stored), Boolean(parsed.data.primary));
      return c.json({ ok: true, id });
    } catch (error) {
      return c.json(toErrorBody(error), 400);
    }
  });

  if (webDir && existsSync(webDir)) {
    app.get("/*", async (c) => {
      const urlPath = c.req.path === "/" ? "/index.html" : c.req.path;
      const filePath = join(webDir, urlPath);
      if (existsSync(filePath)) {
        const { readFile } = await import("node:fs/promises");
        const body = await readFile(filePath);
        const type = filePath.endsWith(".js")
          ? "text/javascript"
          : filePath.endsWith(".css")
            ? "text/css"
            : filePath.endsWith(".html")
              ? "text/html"
              : "application/octet-stream";
        return c.body(body, 200, { "Content-Type": type });
      }
      const index = join(webDir, "index.html");
      if (existsSync(index)) {
        const { readFile } = await import("node:fs/promises");
        return c.html(await readFile(index, "utf8"));
      }
      return c.text("Not found", 404);
    });
  }

  return app;
}
