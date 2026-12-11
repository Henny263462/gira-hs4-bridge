import { z } from "zod";
import { API_KEY_PRESETS, API_PREFIX } from "@gira-hs/api-contract";
import { deny, type App, type AppContext } from "../app-context.ts";
import { hasScope } from "../auth/scopes.ts";
import {
  createApiKey,
  revokeApiKey,
  toApiKeyMetadata,
  updateApiKey,
} from "../persistence/api-keys.ts";

const scopeSchema = z.enum([
  "devices:read",
  "devices:write",
  "rooms:read",
  "diagnostics:read",
  "integrations:read",
  "admin",
  "mcp",
  "mcp:read",
  "mcp:write",
]);

const createSchema = z.object({
  name: z.string().min(1).max(64),
  scopes: z.array(scopeSchema).min(1),
  preset: z.enum(["read-only", "automation", "full-access", "mcp", "custom"]).optional(),
});

const updateSchema = z.object({
  name: z.string().min(1).max(64).optional(),
  scopes: z.array(scopeSchema).optional(),
});

export function registerApiKeyRoutes(app: App, ctx: AppContext): void {
  const { stores } = ctx;

  app.get(`${API_PREFIX}/api-keys`, async (c) => {
    if (!hasScope(c.get("principal"), "admin")) {
      return deny(c);
    }
    const file = await stores.apiKeys.load();
    return c.json({ items: file.keys.map(toApiKeyMetadata) });
  });

  app.post(`${API_PREFIX}/api-keys`, async (c) => {
    if (!hasScope(c.get("principal"), "admin")) {
      return deny(c);
    }
    const parsed = createSchema.safeParse(await c.req.json());
    if (!parsed.success) {
      return c.json(
        { error: { code: "WriteRejectedError", message: "Invalid API key body" } },
        400,
      );
    }
    const scopes =
      parsed.data.preset && parsed.data.preset !== "custom"
        ? [...API_KEY_PRESETS[parsed.data.preset].scopes]
        : parsed.data.scopes;
    const created = await createApiKey(stores, { name: parsed.data.name, scopes });
    return c.json({ token: created.token, ...toApiKeyMetadata(created.metadata) }, 201);
  });

  app.patch(`${API_PREFIX}/api-keys/:id`, async (c) => {
    if (!hasScope(c.get("principal"), "admin")) {
      return deny(c);
    }
    const parsed = updateSchema.safeParse(await c.req.json());
    if (!parsed.success) {
      return c.json(
        { error: { code: "WriteRejectedError", message: "Invalid API key body" } },
        400,
      );
    }
    const updated = await updateApiKey(stores, c.req.param("id"), parsed.data);
    if (!updated) {
      return c.json({ error: { code: "WriteRejectedError", message: "API key not found" } }, 404);
    }
    return c.json(toApiKeyMetadata(updated));
  });

  app.delete(`${API_PREFIX}/api-keys/:id`, async (c) => {
    if (!hasScope(c.get("principal"), "admin")) {
      return deny(c);
    }
    const removed = await revokeApiKey(stores, c.req.param("id"));
    if (!removed) {
      return c.json({ error: { code: "WriteRejectedError", message: "API key not found" } }, 404);
    }
    return c.json({ ok: true });
  });
}
