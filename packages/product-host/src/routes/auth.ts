import { deleteCookie, getCookie } from "hono/cookie";
import { z } from "zod";
import { API_PREFIX, type AuthStatusResponse } from "@gira-hs/api-contract";
import { AuthenticationError, toErrorBody } from "@gira-hs/model";
import type { App, AppContext } from "../app-context.ts";
import { hashPassword, verifyPassword } from "../auth/passwords.ts";
import { isLocalRequest, issueSession, SESSION_COOKIE } from "../auth/session.ts";
import type { StoredUser } from "../persistence/stores.ts";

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
  setupCode: z.string().max(32).optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: z.string().min(8).max(256),
});

export function registerAuthRoutes(app: App, ctx: AppContext): void {
  const { stores, trustProxy, distribution, instanceMode } = ctx;
  const { setupGate } = ctx.options;

  app.get(`${API_PREFIX}/auth/status`, async (c) => {
    const users = await stores.auth.list();
    const principal = c.get("principal");
    const body: AuthStatusResponse = {
      setupRequired: users.length === 0,
      setupCodeRequired: users.length === 0 && !isLocalRequest(c, trustProxy),
      authenticated: Boolean(principal && principal.kind === "session"),
      distribution,
      hostMode: distribution,
      instanceMode,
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
    if (!isLocalRequest(c, trustProxy) && !setupGate.verify(parsed.data.setupCode)) {
      return c.json(
        {
          error: {
            code: "SetupCodeError",
            message: parsed.data.setupCode
              ? "Wrong setup code"
              : "Enter the setup code from the bridge log",
          },
        },
        403,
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
}
