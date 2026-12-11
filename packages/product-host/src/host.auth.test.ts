import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { silentLogger } from "@gira-hs/model";
import { SESSION_COOKIE, createApp, SetupGate } from "./app.ts";
import { BridgeManager } from "./bridge.ts";
import { cookieHeader, setupSession } from "./host.test-helpers.ts";
import { FileStores } from "./persistence/stores.ts";

describe("product host auth", () => {
  it("runs first setup, rejects a second setup, login, logout, and session expiry", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gira-auth-"));
    const stores = new FileStores(dir);
    const bridge = new BridgeManager(silentLogger);
    const app = createApp({
      bridge,
      stores,
      bind: "127.0.0.1",
      port: 8787,
      mode: "standalone",
      setupGate: new SetupGate(),
    });

    const first = await setupSession(app);
    const second = await app.request("/api/v1/auth/setup", {
      method: "POST",
      headers: first.headers,
      body: JSON.stringify({
        username: "other",
        password: "super-secret",
        passwordConfirm: "super-secret",
      }),
    });
    expect(second.status).toBe(403);

    await app.request("/api/v1/auth/logout", { method: "POST", headers: first.headers });
    const denied = await app.request("/api/v1/devices", { headers: first.headers });
    expect(denied.status).toBe(401);

    const status = await app.request("/api/v1/auth/status");
    const anon = cookieHeader(status);
    const bad = await app.request("/api/v1/auth/login", {
      method: "POST",
      headers: {
        Cookie: anon.cookie,
        "X-CSRF-Token": anon.csrf,
        Origin: "http://127.0.0.1:8787",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ username: "admin", password: "wrong-password" }),
    });
    expect(bad.status).toBe(401);

    const ok = await app.request("/api/v1/auth/login", {
      method: "POST",
      headers: {
        Cookie: anon.cookie,
        "X-CSRF-Token": anon.csrf,
        Origin: "http://127.0.0.1:8787",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ username: "admin", password: "super-secret" }),
    });
    expect(ok.status).toBe(200);

    await stores.sessions.put({
      id: "expired",
      userId: (await stores.auth.list())[0]?.id ?? "",
      createdAt: new Date(0).toISOString(),
      expiresAt: new Date(0).toISOString(),
    });
    const expired = await app.request("/api/v1/devices", {
      headers: { Cookie: `${SESSION_COOKIE}=expired`, Origin: "http://127.0.0.1:8787" },
    });
    expect(expired.status).toBe(401);
  });

  it("rejects a setup password shorter than 8 characters", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gira-short-"));
    const app = createApp({
      bridge: new BridgeManager(silentLogger),
      stores: new FileStores(dir),
      bind: "127.0.0.1",
      port: 8787,
      mode: "standalone",
      setupGate: new SetupGate(),
    });
    const status = await app.request("/api/v1/auth/status");
    const { cookie, csrf } = cookieHeader(status);
    const short = await app.request("/api/v1/auth/setup", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookie,
        "X-CSRF-Token": csrf,
        Origin: "http://127.0.0.1:8787",
      },
      body: JSON.stringify({
        username: "admin",
        password: "short",
        passwordConfirm: "short",
      }),
    });
    expect(short.status).toBe(400);
    expect(await short.json()).toMatchObject({
      error: { message: "Password must be at least 8 characters" },
    });
  });

  it("rejects CSRF and foreign Origin attempts", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gira-csrf-"));
    const stores = new FileStores(dir);
    const app = createApp({
      bridge: new BridgeManager(silentLogger),
      stores,
      bind: "127.0.0.1",
      port: 8787,
      mode: "standalone",
      setupGate: new SetupGate(),
    });
    const session = await setupSession(app);
    const csrf = await app.request("/api/v1/connections", {
      method: "PUT",
      headers: { ...session.headers, "X-CSRF-Token": "nope" },
      body: JSON.stringify({
        name: "x",
        host: "127.0.0.1",
        username: "u",
        password: "p",
      }),
    });
    expect(csrf.status).toBe(403);

    const origin = await app.request("/api/v1/devices", {
      headers: { Cookie: session.cookie, Origin: "https://evil.example" },
    });
    expect(origin.status).toBe(403);
  });
});
