import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { Hono } from "hono";
import type { Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { cors } from "hono/cors";
import { z } from "zod";
import {
  API_KEY_PRESETS,
  API_PREFIX,
  API_VERSION,
  MCP_HTTP_PATH,
  OPENAPI_DOCUMENT,
  type AuthStatusResponse,
  type HostDistribution,
  type IntegrationsResponse,
  type ProductHostMode,
  type WsEvent,
} from "@gira-hs/api-contract";
import { AuthenticationError, createLogger, isGiraError, toErrorBody } from "@gira-hs/model";
import type { ConnectionConfig } from "@gira-hs/model";
import {
  formatFingerprint,
  isTlsFailure,
  probeTlsCertificate,
  UNTRUSTED_CERT_HINT,
} from "@gira-hs/protocol";
import { GiraRuntime } from "@gira-hs/runtime";
import type { BridgeManager } from "./bridge.ts";
import { hashPassword, randomToken, verifyPassword } from "./auth/passwords.ts";
import type { AuthPrincipal } from "./auth/principal.ts";
import { hasScope } from "./auth/scopes.ts";
import {
  capabilityState,
  findCapabilityByKo,
  toDeviceDto,
  toDeviceStateDto,
  toFloorDto,
  toRoomDto,
} from "./devices.ts";
import { buildHostResponse, hostHeadline, IntegrationRegistry } from "./integrations/registry.ts";
import { allowedOrigins, originAllowed } from "./origin.ts";
import {
  createApiKey,
  lookupApiKey,
  revokeApiKey,
  toApiKeyMetadata,
  touchApiKey,
  updateApiKey,
} from "./persistence/api-keys.ts";
import { generateBridgeUsername, generateHomeKitPin } from "./persistence/migrate.ts";
import type { FileStores, StoredConnection, StoredUser } from "./persistence/stores.ts";
import { jsonSafe } from "./json.ts";
import { resolveIndexHtml, resolveStaticFile } from "./static.ts";

export type { AuthPrincipal } from "./auth/principal.ts";

export const SESSION_COOKIE = "gira_hs_session";
export const CSRF_COOKIE = "gira_hs_csrf";
export const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

const writeSchema = z.object({
  value: z.union([z.string(), z.number(), z.boolean()]),
});

const connectionSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().min(1),
  host: z.string().min(1),
  port: z.number().int().min(1).default(443),
  username: z.string().min(1),
  password: z.string().max(256).optional().default(""),
  tls: z
    .object({
      fingerprintSha256: z.string().optional(),
      caPem: z.string().optional(),
      useSystemCa: z.boolean().optional(),
    })
    .default({}),
  rest: z.object({ enabled: z.boolean(), clientId: z.string().optional() }).optional(),
  primary: z.boolean().optional(),
  designId: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z
      .string()
      .regex(/^[A-Za-z0-9_-]{1,16}$/)
      .optional(),
  ),
});

const loginSchema = z.object({
  username: z.string().min(1).max(64),
  password: z.string().min(1).max(256),
});

const setupSchema = z.object({
  username: z.string().trim().min(1, "Username is required").max(64),
  password: z.string().min(8, "Password must be at least 8 characters").max(256),
  passwordConfirm: z
    .string()
    .min(8, "Password confirmation must be at least 8 characters")
    .max(256),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: z.string().min(8).max(256),
});

export interface AppOptions {
  bridge: BridgeManager;
  stores: FileStores;
  webDir?: string;
  bind: string;
  port: number;
  mode: ProductHostMode;
  distribution?: HostDistribution;
  version?: string;
  registry?: IntegrationRegistry;
  managementEnabled?: boolean;
  restartIntegration?: (id: string) => Promise<void>;
  publicBaseUrl?: string;
  devOrigin?: string;
  trustProxy?: boolean;
  setupGate: SetupGate;
}

export class SetupGate {
  private chain = Promise.resolve();

  run<T>(fn: () => Promise<T>): Promise<T> {
    let release!: () => void;
    const previous = this.chain;
    this.chain = new Promise<void>((resolve) => {
      release = resolve;
    });
    return previous.then(fn).finally(() => release());
  }
}

const PUBLIC_AUTH = new Set([
  `GET ${API_PREFIX}/auth/status`,
  `POST ${API_PREFIX}/auth/login`,
  `POST ${API_PREFIX}/auth/setup`,
]);

function storedConnection(id: string, data: z.infer<typeof connectionSchema>): StoredConnection {
  return {
    id,
    name: data.name,
    host: data.host,
    port: data.port,
    username: data.username,
    tls: data.tls,
    rest: data.rest,
    primary: data.primary,
    designId: data.designId,
  };
}

function runtimeConfigFromBody(
  id: string,
  data: z.infer<typeof connectionSchema>,
  password: string,
): ConnectionConfig {
  return {
    id,
    name: data.name,
    host: data.host,
    port: data.port,
    username: data.username,
    password,
    tls: data.tls,
    designId: data.designId,
    rest: data.rest ? { enabled: data.rest.enabled, clientId: data.rest.clientId } : undefined,
  };
}

async function connectionFaultBody(
  error: unknown,
  host: string,
  port: number,
): Promise<{ error: Record<string, unknown> }> {
  const body = toErrorBody(error);
  if (isTlsFailure(error) || /certificate|UNABLE_TO_VERIFY/i.test(body.error.message)) {
    try {
      const probe = await probeTlsCertificate(host, port);
      return {
        error: {
          code: "TlsError",
          message: `${UNTRUSTED_CERT_HINT} Observed fingerprint: ${formatFingerprint(probe.fingerprintSha256)}.`,
          observedFingerprintSha256: probe.fingerprintSha256,
          subject: probe.subject,
          issuer: probe.issuer,
        },
      };
    } catch {
      return { error: { code: "TlsError", message: UNTRUSTED_CERT_HINT } };
    }
  }
  return body;
}

function cookieSecure(c: Context, trustProxy: boolean): boolean {
  if (new URL(c.req.url).protocol === "https:") {
    return true;
  }
  return trustProxy && c.req.header("x-forwarded-proto") === "https";
}

function contentTypeFor(filePath: string): string {
  switch (extname(filePath)) {
    case ".js":
      return "text/javascript";
    case ".css":
      return "text/css";
    case ".html":
      return "text/html";
    case ".svg":
      return "image/svg+xml";
    case ".json":
      return "application/json";
    case ".woff2":
      return "font/woff2";
    default:
      return "application/octet-stream";
  }
}

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) {
    return out;
  }
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name) {
      out[name] = decodeURIComponent(rest.join("="));
    }
  }
  return out;
}

type AppEnv = { Variables: { principal: AuthPrincipal | null } };

export function createApp(options: AppOptions): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  const {
    bridge,
    stores,
    webDir,
    bind,
    port,
    mode,
    version = "0.1.0",
    managementEnabled = true,
    restartIntegration,
    publicBaseUrl,
    devOrigin,
    trustProxy = false,
    setupGate,
  } = options;
  const distribution = options.distribution ?? mode;
  const registry = options.registry ?? new IntegrationRegistry(distribution);

  const hostPayload = () =>
    buildHostResponse({
      distribution,
      version,
      managementEnabled,
      registry,
    });

  const deny = (c: Context, message = "Insufficient scope") =>
    c.json({ error: { code: "AuthenticationError", message } }, 403);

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

  app.get(`${API_PREFIX}/auth/status`, async (c) => {
    const users = await stores.auth.list();
    const principal = c.get("principal");
    const body: AuthStatusResponse = {
      setupRequired: users.length === 0,
      authenticated: Boolean(principal && principal.kind === "session"),
      distribution,
      hostMode: distribution,
      username: principal && principal.kind === "session" ? principal.username : undefined,
      role: principal && principal.kind === "session" ? principal.role : undefined,
    };
    return c.json(body);
  });

  app.post(`${API_PREFIX}/auth/setup`, async (c) => {
    const parsed = setupSchema.safeParse(await c.req.json());
    if (!parsed.success) {
      return c.json(
        {
          error: {
            code: "WriteRejectedError",
            message: parsed.error.issues[0]?.message ?? "Invalid setup body",
          },
        },
        400,
      );
    }
    if (parsed.data.password !== parsed.data.passwordConfirm) {
      return c.json(
        { error: { code: "WriteRejectedError", message: "Passwords do not match" } },
        400,
      );
    }
    try {
      const user = await setupGate.run(async () => {
        const existing = await stores.auth.list();
        if (existing.length > 0) {
          throw new AuthenticationError("Setup already completed");
        }
        const now = new Date().toISOString();
        const created: StoredUser = {
          id: crypto.randomUUID(),
          username: parsed.data.username.trim(),
          passwordHash: await hashPassword(parsed.data.password),
          role: "admin",
          createdAt: now,
          updatedAt: now,
        };
        await stores.auth.save({ users: [created] });
        return created;
      });
      await issueSession(c, stores, user, trustProxy);
      return c.json({ ok: true, username: user.username, role: user.role });
    } catch (error) {
      return c.json(toErrorBody(error), error instanceof AuthenticationError ? 403 : 400);
    }
  });

  app.post(`${API_PREFIX}/auth/login`, async (c) => {
    const parsed = loginSchema.safeParse(await c.req.json());
    if (!parsed.success) {
      return c.json(
        { error: { code: "AuthenticationError", message: "Invalid credentials" } },
        401,
      );
    }
    const user = await stores.auth.findByUsername(parsed.data.username);
    if (!user || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
      return c.json(
        { error: { code: "AuthenticationError", message: "Invalid credentials" } },
        401,
      );
    }
    await issueSession(c, stores, user, trustProxy);
    return c.json({ ok: true, username: user.username, role: user.role });
  });

  app.post(`${API_PREFIX}/auth/logout`, async (c) => {
    const sid = getCookie(c, SESSION_COOKIE);
    if (sid) {
      await stores.sessions.delete(sid);
    }
    deleteCookie(c, SESSION_COOKIE, { path: "/" });
    return c.json({ ok: true });
  });

  app.post(`${API_PREFIX}/auth/change-password`, async (c) => {
    const principal = c.get("principal");
    if (!principal || principal.kind !== "session") {
      return c.json(
        { error: { code: "AuthenticationError", message: "Authentication required" } },
        401,
      );
    }
    const parsed = changePasswordSchema.safeParse(await c.req.json());
    if (!parsed.success) {
      return c.json({ error: { code: "WriteRejectedError", message: "Invalid body" } }, 400);
    }
    const user = await stores.auth.findById(principal.userId);
    if (!user || !(await verifyPassword(parsed.data.currentPassword, user.passwordHash))) {
      return c.json(
        { error: { code: "AuthenticationError", message: "Invalid credentials" } },
        401,
      );
    }
    const next = {
      ...user,
      passwordHash: await hashPassword(parsed.data.newPassword),
      updatedAt: new Date().toISOString(),
    };
    const file = await stores.auth.load();
    await stores.auth.save({
      users: file.users.map((item) => (item.id === user.id ? next : item)),
    });
    return c.json({ ok: true });
  });

  app.get(`${API_PREFIX}/status`, (c) => {
    const runtime = bridge.primary();
    return c.json({
      status: runtime?.status ?? "disconnected",
      apiVersion: API_VERSION,
      primaryConnectionId: bridge.primaryId,
      distribution,
      hostMode: distribution,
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

  app.get(`${API_PREFIX}/devices`, (c) => {
    if (!hasScope(c.get("principal"), "devices:read")) {
      return deny(c);
    }
    const runtime = bridge.primary();
    const devices = (runtime?.devices ?? []).map((device) => ({
      ...toDeviceDto(runtime, device),
      state: runtime ? capabilityState(runtime, device) : {},
    }));
    return c.json(jsonSafe(devices));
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

  app.get(`${API_PREFIX}/datapoints`, (c) => {
    if (!hasScope(c.get("principal"), "diagnostics:read")) {
      return deny(c);
    }
    return c.json(jsonSafe(bridge.primary()?.project?.datapoints ?? []));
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
      await runtime.setCapability(c.req.param("id"), c.req.param("capability"), parsed.data.value);
      return c.json({ ok: true });
    } catch (error) {
      return c.json(toErrorBody(error), 400);
    }
  });

  app.get(`${API_PREFIX}/diagnostics`, (c) => {
    if (!hasScope(c.get("principal"), "diagnostics:read")) {
      return deny(c);
    }
    return c.json(bridge.primary()?.diagnostics() ?? { status: "disconnected" });
  });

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
    const parsed = z
      .object({
        name: z.string().min(1).max(64),
        scopes: z
          .array(
            z.enum([
              "devices:read",
              "devices:write",
              "rooms:read",
              "diagnostics:read",
              "integrations:read",
              "admin",
              "mcp",
              "mcp:read",
              "mcp:write",
            ]),
          )
          .min(1),
        preset: z.enum(["read-only", "automation", "full-access", "mcp", "custom"]).optional(),
      })
      .safeParse(await c.req.json());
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
    const parsed = z
      .object({
        name: z.string().min(1).max(64).optional(),
        scopes: z
          .array(
            z.enum([
              "devices:read",
              "devices:write",
              "rooms:read",
              "diagnostics:read",
              "integrations:read",
              "admin",
              "mcp",
              "mcp:read",
              "mcp:write",
            ]),
          )
          .optional(),
      })
      .safeParse(await c.req.json());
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

  app.get(`${API_PREFIX}/mcp`, (c) => {
    if (
      !hasScope(c.get("principal"), "integrations:read") &&
      !hasScope(c.get("principal"), "mcp:read")
    ) {
      return deny(c);
    }
    const origin = publicBaseUrl ?? `http://${bind === "0.0.0.0" ? "127.0.0.1" : bind}:${port}`;
    return c.json({
      enabled: managementEnabled,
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
        packageName: "@gira-hs/mcp",
      },
    });
  });

  app.get(`${API_PREFIX}/sdk`, (c) =>
    c.json({
      packageName: "@gira-hs/sdk",
      install: "pnpm add @gira-hs/sdk",
      example: `import { createGiraClient } from "@gira-hs/sdk";

const gira = createGiraClient({
  baseUrl: "http://127.0.0.1:${port}",
  apiKey: process.env.GIRA_API_KEY
});

const devices = await gira.devices.list();
await gira.devices.setCapability(devices[0].id, "brightness", 50);`,
      documentationUrl: "/docs/sdk.md",
    }),
  );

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
    const parsed = z
      .object({
        enabled: z.boolean().optional(),
        bridgeName: z.string().min(1).max(64).optional(),
        pin: z
          .string()
          .regex(/^\d{3}-\d{2}-\d{3}$/)
          .optional(),
        port: z.number().int().min(1).max(65535).optional(),
        advertiser: z.enum(["ciao", "bonjour", "avahi"]).optional(),
      })
      .safeParse(await c.req.json());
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
      bind,
      port,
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
      bind,
      port,
    });
    return c.json({ ok: true });
  });

  if (webDir && existsSync(webDir)) {
    app.get("/*", async (c) => {
      if (c.req.path.startsWith("/api/")) {
        return c.text("Not found", 404);
      }
      const filePath = resolveStaticFile(webDir, c.req.path === "/" ? "/index.html" : c.req.path);
      if (filePath) {
        const body = await readFile(filePath);
        return c.body(body, 200, { "Content-Type": contentTypeFor(filePath) });
      }
      const index = resolveIndexHtml(webDir);
      if (index) {
        return c.html(await readFile(index, "utf8"));
      }
      return c.text("Not found", 404);
    });
  }

  return app;
}

function ensureCsrfCookie(c: Context, trustProxy: boolean): void {
  if (!getCookie(c, CSRF_COOKIE)) {
    setCookie(c, CSRF_COOKIE, randomToken(24), {
      path: "/",
      httpOnly: false,
      sameSite: "Lax",
      secure: cookieSecure(c, trustProxy),
    });
  }
}

async function authenticate(c: Context, stores: FileStores): Promise<AuthPrincipal | null> {
  const bearer = c.req.header("authorization");
  if (bearer?.startsWith("Bearer ")) {
    const token = bearer.slice("Bearer ".length).trim();
    const hashed = await lookupApiKey(stores, token);
    if (hashed) {
      void touchApiKey(stores, hashed.id);
      return { kind: "service", tokenId: hashed.id, scopes: hashed.scopes };
    }
    const secrets = await stores.secrets.load();
    const tokenId = Object.entries(secrets.serviceTokens).find(([, value]) => value === token)?.[0];
    if (tokenId) {
      return { kind: "service", tokenId, scopes: ["admin"] };
    }
  }
  const sid = getCookie(c, SESSION_COOKIE);
  if (!sid) {
    return null;
  }
  const session = await stores.sessions.get(sid);
  if (!session) {
    return null;
  }
  const user = await stores.auth.findById(session.userId);
  if (!user) {
    return null;
  }
  return { kind: "session", userId: user.id, username: user.username, role: user.role };
}

async function issueSession(
  c: Context,
  stores: FileStores,
  user: StoredUser,
  trustProxy: boolean,
): Promise<void> {
  const id = randomToken(32);
  const now = new Date();
  await stores.sessions.put({
    id,
    userId: user.id,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
  });
  setCookie(c, SESSION_COOKIE, id, {
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
    secure: cookieSecure(c, trustProxy),
  });
}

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
