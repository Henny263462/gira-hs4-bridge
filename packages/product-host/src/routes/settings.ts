import { networkInterfaces } from "node:os";
import { z } from "zod";
import { API_PREFIX, type SettingsResponse } from "@gira-hs/api-contract";
import { deny, type App, type AppContext } from "../app-context.ts";
import { hasScope } from "../auth/scopes.ts";

const settingsSchema = z.object({
  network: z
    .object({
      bind: z.union([z.literal("localhost"), z.ipv4(), z.ipv6()]),
      port: z.number().int().min(1).max(65535),
    })
    .optional(),
  mcp: z.object({ enabled: z.boolean() }).optional(),
});

function lanAddresses(): string[] {
  const result: string[] = [];
  for (const entries of Object.values(networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal && !entry.address.startsWith("169.254.")) {
        result.push(entry.address);
      }
    }
  }
  return result;
}

export function registerSettingsRoutes(app: App, ctx: AppContext): void {
  const { stores, bind, port, version, distribution } = ctx;
  const { network, dataDir } = ctx.options;

  const settingsBody = async (): Promise<SettingsResponse> => {
    const config = await stores.config.load();
    const live = network?.active() ?? { bind, port };
    return {
      network: {
        bind: config.bind ?? bind,
        port: config.port ?? port,
        activeBind: live.bind,
        activePort: live.port,
        sources: network?.sources() ?? { bind: "option", port: "option" },
        lanAddresses: lanAddresses(),
        lastError: network?.lastError(),
      },
      mcp: { enabled: config.mcp?.enabled !== false },
      server: {
        version,
        distribution,
        startedAt: (network?.startedAt ?? new Date()).toISOString(),
        nodeVersion: process.version,
        platform: process.platform,
        dataDir,
      },
    };
  };

  app.get(`${API_PREFIX}/settings`, async (c) => {
    if (!hasScope(c.get("principal"), "admin")) {
      return deny(c);
    }
    return c.json(await settingsBody());
  });

  app.put(`${API_PREFIX}/settings`, async (c) => {
    if (!hasScope(c.get("principal"), "admin")) {
      return deny(c);
    }
    const parsed = settingsSchema.safeParse(await c.req.json());
    if (!parsed.success) {
      return c.json(
        {
          error: {
            code: "WriteRejectedError",
            message: parsed.error.issues[0]?.message ?? "Invalid settings",
          },
        },
        400,
      );
    }
    const config = await stores.config.load();
    await stores.config.save({
      ...config,
      ...(parsed.data.network
        ? { bind: parsed.data.network.bind, port: parsed.data.network.port }
        : {}),
      ...(parsed.data.mcp ? { mcp: { ...config.mcp, enabled: parsed.data.mcp.enabled } } : {}),
    });
    return c.json(await settingsBody());
  });

  app.post(`${API_PREFIX}/settings/network/apply`, async (c) => {
    if (!hasScope(c.get("principal"), "admin")) {
      return deny(c);
    }
    if (!network) {
      return c.json(
        { error: { code: "WriteRejectedError", message: "This host cannot rebind at runtime" } },
        400,
      );
    }
    const config = await stores.config.load();
    const target = { bind: config.bind ?? bind, port: config.port ?? port };
    setTimeout(() => {
      void network.apply(target.bind, target.port).catch(() => undefined);
    }, 250);
    return c.json({ ok: true, bind: target.bind, port: target.port });
  });
}
