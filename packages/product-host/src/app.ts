import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { Hono } from "hono";
import type { Context } from "hono";
import { getCookie, setCookie, deleteCookie } from "hono/cookie";
import { cors } from "hono/cors";
import { z } from "zod";
import {
  API_PREFIX,
  API_VERSION,
  type AuthStatusResponse,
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
import { allowedOrigins, originAllowed } from "./origin.ts";
import type { FileStores, StoredConnection, StoredUser } from "./persistence/stores.ts";
import { jsonSafe } from "./json.ts";
import { resolveIndexHtml, resolveStaticFile } from "./static.ts";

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

export type AuthPrincipal =
  | { kind: "session"; userId: string; username: string; role: "admin" }
  | { kind: "service"; tokenId: string };

export interface AppOptions {
  bridge: BridgeManager;
  stores: FileStores;
  webDir?: string;
  bind: string;
  port: number;
  mode: ProductHostMode;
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
    devOrigin,
    trustProxy = false,
    setupGate,
  } = options;

  if (devOrigin) {
    app.use(
      "*",
      cors({
        origin: devOrigin,
        credentials: true,
        allowHeaders: ["Content-Type", "X-CSRF-Token"],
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
      hostMode: mode,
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
      hostMode: mode,
    });
  });

  app.get(`${API_PREFIX}/project`, (c) => c.json(jsonSafe(bridge.primary()?.project ?? null)));

  app.get(`${API_PREFIX}/rooms`, (c) =>
    c.json(
      jsonSafe(
        (bridge.primary()?.rooms ?? []).map((room) => ({
          id: room.id,
          name: room.name,
          floorId: room.floorId,
        })),
      ),
    ),
  );

  app.get(`${API_PREFIX}/devices`, (c) => {
    const runtime = bridge.primary();
    const devices = (runtime?.devices ?? []).map((device) => ({
      id: device.id,
      name: device.name,
      templateId: device.templateId,
      semanticType: device.semanticType,
      capabilities: device.capabilities.map((capability) => ({
        id: capability.id,
        kind: capability.kind,
        writable: capability.writable,
        ko: capability.ko,
      })),
      roomIds:
        runtime?.project?.placements
          .filter((item) => item.deviceId === device.id)
          .map((item) => item.roomId) ?? [],
      state: runtime?.getState(device.id) ?? {},
    }));
    return c.json(jsonSafe(devices));
  });

  app.get(`${API_PREFIX}/devices/:id`, (c) => {
    const runtime = bridge.primary();
    const device = runtime?.devices.find((item) => item.id === c.req.param("id"));
    if (!device) {
      return c.json({ error: { code: "DiscoveryError", message: "Device not found" } }, 404);
    }
    return c.json(
      jsonSafe({
        id: device.id,
        name: device.name,
        templateId: device.templateId,
        semanticType: device.semanticType,
        capabilities: device.capabilities.map((capability) => ({
          id: capability.id,
          kind: capability.kind,
          writable: capability.writable,
          ko: capability.ko,
          slot: capability.slot,
        })),
        state: runtime?.getState(device.id) ?? {},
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

  app.get(`${API_PREFIX}/datapoints`, (c) =>
    c.json(jsonSafe(bridge.primary()?.project?.datapoints ?? [])),
  );

  app.post(`${API_PREFIX}/discovery/rescan`, async (c) => {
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

  app.get(`${API_PREFIX}/diagnostics`, (c) =>
    c.json(bridge.primary()?.diagnostics() ?? { status: "disconnected" }),
  );

  app.get(`${API_PREFIX}/integrations`, (c) => c.json(integrationsFor(mode)));

  app.get(`${API_PREFIX}/connections`, async (c) => {
    const config = await stores.config.load();
    return c.json(config.connections);
  });

  app.post(`${API_PREFIX}/connections/tls-probe`, async (c) => {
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
    const secrets = await stores.secrets.load();
    const tokenId = Object.entries(secrets.serviceTokens).find(([, value]) => value === token)?.[0];
    if (tokenId) {
      return { kind: "service", tokenId };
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

function integrationsFor(mode: ProductHostMode): IntegrationsResponse {
  const homebridgeActive = mode === "homebridge";
  const standaloneActive = mode === "standalone";
  return {
    hostMode: mode,
    embeddedServer: true,
    items: [
      {
        id: "homebridge",
        name: "Homebridge",
        status: homebridgeActive ? "active" : "available",
        detail: homebridgeActive
          ? "Active. Embedded management server is running inside the plugin."
          : "Install homebridge-gira-hs. The plugin embeds this same management UI.",
      },
      {
        id: "standalone",
        name: "Standalone",
        status: standaloneActive ? "active" : "available",
        detail: standaloneActive
          ? "Active. gira-hs-server is the product host without another platform."
          : "gira-hs-server uses the same product host as Homebridge.",
      },
      {
        id: "home-assistant",
        name: "Home Assistant",
        status: "coming_soon",
        detail: "Same API contract, auth model, device model, and web UI. Coming soon.",
      },
      {
        id: "iobroker",
        name: "ioBroker",
        status: "coming_soon",
        detail: "Will embed GiraProductHost directly. Coming soon.",
      },
    ],
  };
}

export function toWsEvent(
  id: string,
  event: { type: string } & Record<string, unknown>,
): WsEvent | undefined {
  if (event.type === "status") {
    return {
      type: "connection",
      payload: { status: event.status as never, connectionId: id },
    };
  }
  if (event.type === "state") {
    return {
      type: "state",
      payload: {
        ko: String(event.ko),
        value: event.value as string | number,
        source: event.source === "live" ? "live" : "scan",
        generation: typeof event.generation === "number" ? event.generation : undefined,
      },
    };
  }
  if (event.type === "project") {
    const project = event.project as { projectId?: string } | undefined;
    return { type: "project", payload: { projectId: project?.projectId ?? "" } };
  }
  if (event.type === "ready") {
    return { type: "discovery", payload: { phase: "ready" } };
  }
  if (event.type === "error") {
    return {
      type: "discovery",
      payload: {
        phase: "error",
        message: typeof event.message === "string" ? event.message : "",
      },
    };
  }
  return undefined;
}
