import { Hono } from "hono";
import type { AppContext, AppEnv, AppOptions } from "./app-context.ts";
import { IntegrationRegistry } from "./integrations/registry.ts";
import { registerActivityRoutes } from "./routes/activity.ts";
import { registerApiKeyRoutes } from "./routes/api-keys.ts";
import { registerAuthRoutes } from "./routes/auth.ts";
import { registerCatalogRoutes } from "./routes/catalog.ts";
import { registerConnectionRoutes } from "./routes/connections.ts";
import { registerDeviceRoutes } from "./routes/devices.ts";
import { registerDiagnosticsRoutes } from "./routes/diagnostics.ts";
import { registerInstanceRoutes } from "./routes/instance.ts";
import { registerIntegrationRoutes } from "./routes/integrations.ts";
import { registerMiddleware } from "./routes/middleware.ts";
import { registerSettingsRoutes } from "./routes/settings.ts";
import { registerWebRoutes } from "./routes/web.ts";

export type { AuthPrincipal } from "./auth/principal.ts";
export type { AppOptions, NetworkControl } from "./app-context.ts";
export { SESSION_COOKIE, CSRF_COOKIE, SESSION_TTL_MS, parseCookieHeader } from "./auth/session.ts";
export { SetupGate } from "./setup-gate.ts";
export { toWsEvent } from "./ws-event.ts";

export function createApp(options: AppOptions): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  const distribution = options.distribution ?? options.mode;
  const ctx: AppContext = {
    options,
    bridge: options.bridge,
    stores: options.stores,
    bind: options.bind,
    port: options.port,
    version: options.version ?? "0.1.0",
    managementEnabled: options.managementEnabled ?? true,
    trustProxy: options.trustProxy ?? false,
    distribution,
    instanceMode: options.instance?.mode ?? "server",
    registry: options.registry ?? new IntegrationRegistry(distribution),
  };

  registerMiddleware(app, ctx);
  registerInstanceRoutes(app, ctx);
  registerAuthRoutes(app, ctx);
  registerCatalogRoutes(app, ctx);
  registerDeviceRoutes(app, ctx);
  registerActivityRoutes(app, ctx);
  registerIntegrationRoutes(app, ctx);
  registerApiKeyRoutes(app, ctx);
  registerSettingsRoutes(app, ctx);
  registerDiagnosticsRoutes(app, ctx);
  registerConnectionRoutes(app, ctx);
  registerWebRoutes(app, options.webDir);

  return app;
}
