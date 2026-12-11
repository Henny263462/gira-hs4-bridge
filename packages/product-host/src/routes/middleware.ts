import { getCookie } from "hono/cookie";
import { cors } from "hono/cors";
import { API_PREFIX, API_VERSION } from "@gira-hs/api-contract";
import { deny, type App, type AppContext } from "../app-context.ts";
import { hasScope } from "../auth/scopes.ts";
import { authenticate, CSRF_COOKIE, ensureCsrfCookie } from "../auth/session.ts";
import { forwardRequest, forwardScope, isLocalPath } from "../instance.ts";
import { allowedOrigins, originAllowed } from "../origin.ts";

const PUBLIC_AUTH = new Set([
  `GET ${API_PREFIX}/auth/status`,
  `POST ${API_PREFIX}/auth/login`,
  `POST ${API_PREFIX}/auth/setup`,
]);

export function registerMiddleware(app: App, ctx: AppContext): void {
  const { stores, trustProxy, port } = ctx;
  const { devOrigin } = ctx.options;

  if (devOrigin) {
    app.use(
      "*",
      cors({
        origin: devOrigin,
        credentials: true,
        allowHeaders: ["Content-Type", "X-CSRF-Token", "Authorization"],
        allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      }),
    );
  }

  app.use("*", async (c, next) => {
    const origins = allowedOrigins({
      hostHeader: c.req.header("host"),
      forwardedHost: trustProxy ? c.req.header("x-forwarded-host") : undefined,
      forwardedProto: trustProxy ? c.req.header("x-forwarded-proto") : undefined,
      port,
      devOrigin,
    });
    const origin = c.req.header("origin");
    if (!originAllowed(origin, origins)) {
      return c.json({ error: { code: "AuthenticationError", message: "Origin not allowed" } }, 403);
    }
    await next();
  });

  app.use("/api/*", async (c, next) => {
    ensureCsrfCookie(c, trustProxy);
    const method = c.req.method.toUpperCase();
    const key = `${method} ${c.req.path}`;
    const users = await stores.auth.list();
    const setupRequired = users.length === 0;
    const principal = await authenticate(c, stores);
    c.set("principal", principal);

    if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
      if (!principal || principal.kind === "session") {
        const csrfHeader = c.req.header("x-csrf-token");
        const csrfCookie = getCookie(c, CSRF_COOKIE);
        if (!csrfHeader || !csrfCookie || csrfHeader !== csrfCookie) {
          return c.json(
            { error: { code: "AuthenticationError", message: "CSRF token missing or invalid" } },
            403,
          );
        }
      }
    }

    if (PUBLIC_AUTH.has(key)) {
      if (key.endsWith("/auth/setup") && !setupRequired) {
        return c.json(
          { error: { code: "AuthenticationError", message: "Setup already completed" } },
          403,
        );
      }
      await next();
      return;
    }

    if (setupRequired) {
      return c.json(
        { error: { code: "AuthenticationError", message: "Initial setup required" } },
        401,
      );
    }
    if (!principal) {
      return c.json(
        { error: { code: "AuthenticationError", message: "Authentication required" } },
        401,
      );
    }
    await next();
  });

  registerClientForwarding(app, ctx);
}

function registerClientForwarding(app: App, ctx: AppContext): void {
  const { instance } = ctx.options;
  const { distribution, instanceMode } = ctx;
  if (instance?.mode !== "client") {
    return;
  }
  app.use(`${API_PREFIX}/*`, async (c, next) => {
    const path = c.req.path;
    if (isLocalPath(path)) {
      await next();
      return;
    }
    const method = c.req.method.toUpperCase();
    if (!hasScope(c.get("principal"), forwardScope(method, path))) {
      return deny(c);
    }
    const target = instance.target();
    const isStatus = path === `${API_PREFIX}/status`;
    const offline = (message: string) =>
      c.json({
        status: "disconnected",
        apiVersion: API_VERSION,
        distribution,
        hostMode: distribution,
        instanceMode,
        lastError: message,
      });
    if (!target) {
      const message = "No bridge server configured. Add its address and an API key.";
      return isStatus
        ? offline(message)
        : c.json({ error: { code: "NotConfigured", message } }, 503);
    }
    try {
      const response = await forwardRequest(c.req.raw, path, target);
      if (isStatus && response.ok) {
        const body = (await response.json()) as Record<string, unknown>;
        return c.json({ ...body, distribution, hostMode: distribution, instanceMode });
      }
      if (response.status === 401) {
        const message = "The bridge server rejected the API key";
        return isStatus
          ? offline(message)
          : c.json({ error: { code: "RemoteAuthError", message } }, 502);
      }
      return response;
    } catch (error) {
      const message = `Bridge server ${target.url} is not reachable${
        error instanceof Error ? ` (${error.message})` : ""
      }`;
      return isStatus
        ? offline(message)
        : c.json({ error: { code: "RemoteUnavailable", message } }, 502);
    }
  });
}
