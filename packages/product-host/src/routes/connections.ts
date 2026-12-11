import { z } from "zod";
import { API_PREFIX } from "@gira-hs/api-contract";
import { createLogger, toErrorBody } from "@gira-hs/model";
import { probeTlsCertificate } from "@gira-hs/protocol";
import { GiraRuntime } from "@gira-hs/runtime";
import { deny, type App, type AppContext } from "../app-context.ts";
import { hasScope } from "../auth/scopes.ts";
import {
  connectionFaultBody,
  connectionSchema,
  runtimeConfigFromBody,
  storedConnection,
} from "./connection-helpers.ts";

export function registerConnectionRoutes(app: App, ctx: AppContext): void {
  const { bridge, stores } = ctx;

  app.get(`${API_PREFIX}/connections`, async (c) => {
    if (!hasScope(c.get("principal"), "admin")) {
      return deny(c);
    }
    const config = await stores.config.load();
    return c.json(config.connections);
  });

  app.post(`${API_PREFIX}/connections/tls-probe`, async (c) => {
    if (!hasScope(c.get("principal"), "admin")) {
      return deny(c);
    }
    const parsed = z
      .object({ host: z.string().min(1), port: z.number().int().min(1).default(443) })
      .safeParse(await c.req.json());
    if (!parsed.success) {
      return c.json({ error: { code: "WriteRejectedError", message: "Host is required" } }, 400);
    }
    try {
      const probe = await probeTlsCertificate(parsed.data.host, parsed.data.port);
      return c.json(probe);
    } catch (error) {
      return c.json(toErrorBody(error), 400);
    }
  });

  app.post(`${API_PREFIX}/connections/test`, async (c) => {
    if (!hasScope(c.get("principal"), "admin")) {
      return deny(c);
    }
    const parsed = connectionSchema.safeParse(await c.req.json());
    if (!parsed.success) {
      return c.json({ error: { code: "WriteRejectedError", message: "Invalid connection" } }, 400);
    }
    const password = parsed.data.password.trim();
    const storedPassword = parsed.data.id
      ? ((await stores.secrets.load()).passwords[parsed.data.id] ?? "")
      : "";
    const resolved = password || storedPassword;
    if (!resolved) {
      return c.json(
        { error: { code: "WriteRejectedError", message: "Password is required" } },
        400,
      );
    }
    const runtime = new GiraRuntime(
      runtimeConfigFromBody(parsed.data.id ?? crypto.randomUUID(), parsed.data, resolved),
      { logger: createLogger({ name: "connection-test" }), autoReconnect: false },
    );
    try {
      await runtime.connect();
      const diagnostics = runtime.diagnostics();
      return c.json({
        ok: true,
        status: diagnostics.status,
        designId: diagnostics.designId,
        designSource: diagnostics.designSource,
        projectId: diagnostics.projectId,
        deviceCount: diagnostics.deviceCount,
        roomCount: diagnostics.roomCount,
      });
    } catch (error) {
      return c.json(await connectionFaultBody(error, parsed.data.host, parsed.data.port), 400);
    } finally {
      await runtime.disconnect();
    }
  });

  app.post(`${API_PREFIX}/connections/reconnect`, async (c) => {
    if (!hasScope(c.get("principal"), "admin")) {
      return deny(c);
    }
    const runtime = bridge.primary();
    if (!runtime) {
      return c.json(
        { error: { code: "ConnectionError", message: "No connection configured" } },
        404,
      );
    }
    try {
      await runtime.connect();
      return c.json({ ok: true, status: runtime.status });
    } catch (error) {
      const config = runtime.config;
      return c.json(await connectionFaultBody(error, config.host, config.port), 400);
    }
  });

  app.put(`${API_PREFIX}/connections`, async (c) => {
    if (!hasScope(c.get("principal"), "admin")) {
      return deny(c);
    }
    const parsed = connectionSchema.safeParse(await c.req.json());
    if (!parsed.success) {
      return c.json({ error: { code: "WriteRejectedError", message: "Invalid connection" } }, 400);
    }
    const id = parsed.data.id ?? crypto.randomUUID();
    const stored = storedConnection(id, parsed.data);
    const config = await stores.config.load();
    const secrets = await stores.secrets.load();
    const password = parsed.data.password.trim() || secrets.passwords[id] || "";
    if (!password) {
      return c.json(
        { error: { code: "WriteRejectedError", message: "Password is required" } },
        400,
      );
    }
    const next = config.connections.filter((item) => item.id !== id);
    next.push(stored);
    secrets.passwords[id] = password;
    await stores.secrets.save(secrets);
    await stores.config.save({
      ...config,
      connections: next,
      primaryId: parsed.data.primary || !config.primaryId ? id : config.primaryId,
    });
    try {
      const runtime = await bridge.upsert(
        await stores.toRuntimeConfig(stored),
        Boolean(parsed.data.primary),
      );
      if (runtime.restToken) {
        const nextSecrets = await stores.secrets.load();
        nextSecrets.restTokens[id] = runtime.restToken;
        await stores.secrets.save(nextSecrets);
      }
      const resolvedDesignId = runtime.diagnostics().designId;
      if (resolvedDesignId && stored.designId !== resolvedDesignId) {
        stored.designId = resolvedDesignId;
        const latest = await stores.config.load();
        await stores.config.save({
          ...latest,
          connections: latest.connections.map((item) => (item.id === id ? stored : item)),
        });
      }
      return c.json({ ok: true, id });
    } catch (error) {
      return c.json(await connectionFaultBody(error, parsed.data.host, parsed.data.port), 400);
    }
  });

  app.delete(`${API_PREFIX}/connections/:id`, async (c) => {
    if (!hasScope(c.get("principal"), "admin")) {
      return deny(c);
    }
    const id = c.req.param("id");
    const config = await stores.config.load();
    const existing = config.connections.find((item) => item.id === id);
    if (!existing) {
      return c.json(
        { error: { code: "WriteRejectedError", message: "Connection not found" } },
        404,
      );
    }
    await bridge.remove(id);
    const secrets = await stores.secrets.load();
    delete secrets.passwords[id];
    delete secrets.restTokens[id];
    await stores.secrets.save(secrets);
    const remaining = config.connections.filter((item) => item.id !== id);
    const primaryId = config.primaryId === id ? remaining[0]?.id : config.primaryId;
    await stores.config.save({
      ...config,
      connections: remaining,
      primaryId,
    });
    return c.json({ ok: true });
  });
}
