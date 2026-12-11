import { z } from "zod";
import { API_PREFIX, MCP_HTTP_PATH, type IntegrationsResponse } from "@gira-hs/api-contract";
import { deny, type App, type AppContext } from "../app-context.ts";
import { hasScope } from "../auth/scopes.ts";
import { hostHeadline } from "../integrations/registry.ts";
import { generateBridgeUsername, generateHomeKitPin } from "../persistence/migrate.ts";

const homekitSchema = z.object({
  enabled: z.boolean().optional(),
  bridgeName: z.string().min(1).max(64).optional(),
  pin: z
    .string()
    .regex(/^\d{3}-\d{2}-\d{3}$/)
    .optional(),
  port: z.number().int().min(1).max(65535).optional(),
  advertiser: z.enum(["ciao", "bonjour", "avahi"]).optional(),
});

export function registerIntegrationRoutes(app: App, ctx: AppContext): void {
  const { distribution, managementEnabled, registry, instanceMode, bind, port } = ctx;
  const { network, publicBaseUrl } = ctx.options;

  app.get(`${API_PREFIX}/integrations`, (c) => {
    if (!hasScope(c.get("principal"), "integrations:read")) {
      return deny(c);
    }
    const body: IntegrationsResponse = {
      distribution,
      hostMode: distribution,
      embeddedServer: managementEnabled,
      items: registry.list().map((item) => ({
        ...item,
        detail: item.detail || hostHeadline(distribution),
      })),
    };
    return c.json(body);
  });

  app.get(`${API_PREFIX}/mcp`, (c) => {
    if (
      !hasScope(c.get("principal"), "integrations:read") &&
      !hasScope(c.get("principal"), "mcp:read")
    ) {
      return deny(c);
    }
    const live = network?.active() ?? { bind, port };
    const origin =
      publicBaseUrl ?? `http://${live.bind === "0.0.0.0" ? "127.0.0.1" : live.bind}:${live.port}`;
    return c.json({
      enabled: managementEnabled && instanceMode !== "client",
      httpPath: MCP_HTTP_PATH,
      httpUrl: `${origin}${MCP_HTTP_PATH}`,
      tools: [
        "list_rooms",
        "list_devices",
        "get_device",
        "get_device_state",
        "set_device_capability",
        "rescan_devices",
        "get_diagnostics",
        "list_integrations",
      ],
      resources: ["gira://rooms", "gira://devices", "gira://devices/{id}", "gira://diagnostics"],
      authentication: "api-key",
      stdio: {
        command: "gira-hs-mcp",
        packageName: "gira-hs-mcp",
      },
    });
  });

  app.get(`${API_PREFIX}/sdk`, (c) =>
    c.json({
      packageName: "gira-hs-sdk",
      install: "pnpm add gira-hs-sdk",
      example: `import { createGiraClient } from "gira-hs-sdk";

const gira = createGiraClient({
  baseUrl: "http://127.0.0.1:${port}",
  apiKey: process.env.GIRA_API_KEY
});

const devices = await gira.devices.list();
await gira.devices.setCapability(devices[0].id, "brightness", 50);`,
      documentationUrl: "/docs/sdk.md",
    }),
  );

  registerHomeKitRoutes(app, ctx);
}

function registerHomeKitRoutes(app: App, ctx: AppContext): void {
  const { bridge, stores, distribution, registry } = ctx;
  const { restartIntegration } = ctx.options;

  app.get(`${API_PREFIX}/integrations/homekit`, async (c) => {
    if (!hasScope(c.get("principal"), "integrations:read")) {
      return deny(c);
    }
    const available = distribution === "standalone";
    const config = await stores.config.load();
    const secrets = await stores.secrets.load();
    const homekit = config.homekit;
    const registered = registry.get("homekit");
    return c.json({
      available,
      enabled: Boolean(available && homekit?.enabled !== false && registered),
      bridgeName: homekit?.bridgeName ?? "Gira HomeServer",
      port: homekit?.port ?? 51826,
      advertiser: homekit?.advertiser ?? "ciao",
      accessoryCount: registered?.status === "active" ? (bridge.primary()?.devices.length ?? 0) : 0,
      status: registered?.status === "active" && homekit?.enabled !== false ? "active" : "inactive",
      pinConfigured: Boolean(secrets.homekit?.pin),
      pin: c.get("principal")?.kind === "session" ? secrets.homekit?.pin : undefined,
      setupUri: c.get("principal")?.kind === "session" ? secrets.homekit?.setupUri : undefined,
    });
  });

  app.put(`${API_PREFIX}/integrations/homekit`, async (c) => {
    if (!hasScope(c.get("principal"), "admin")) {
      return deny(c);
    }
    if (distribution !== "standalone") {
      return c.json(
        {
          error: {
            code: "WriteRejectedError",
            message: "HomeKit is only configured in the standalone distribution",
          },
        },
        409,
      );
    }
    const parsed = homekitSchema.safeParse(await c.req.json());
    if (!parsed.success) {
      return c.json(
        { error: { code: "WriteRejectedError", message: "Invalid HomeKit body" } },
        400,
      );
    }
    const config = await stores.config.load();
    const secrets = await stores.secrets.load();
    const current = config.homekit ?? {
      enabled: true,
      bridgeName: "Gira HomeServer",
      port: 51826,
      advertiser: "ciao" as const,
      username: generateBridgeUsername(),
    };
    await stores.config.save({
      ...config,
      homekit: {
        ...current,
        enabled: parsed.data.enabled ?? current.enabled,
        bridgeName: parsed.data.bridgeName ?? current.bridgeName,
        port: parsed.data.port ?? current.port,
        advertiser: parsed.data.advertiser ?? current.advertiser,
      },
    });
    if (parsed.data.pin) {
      secrets.homekit = { pin: parsed.data.pin, setupUri: secrets.homekit?.setupUri };
      await stores.secrets.save(secrets);
    } else if (!secrets.homekit?.pin) {
      secrets.homekit = { pin: generateHomeKitPin() };
      await stores.secrets.save(secrets);
    }
    await restartIntegration?.("homekit");
    return c.json({ ok: true });
  });
}
