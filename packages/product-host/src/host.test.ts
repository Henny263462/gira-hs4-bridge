import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vite-plus/test";
import { WebSocket } from "ws";
import { silentLogger } from "@gira-hs/model";
import { FakeHomeServer } from "@gira-hs/protocol";
import { CSRF_COOKIE, SESSION_COOKIE, createApp, SetupGate } from "./app.ts";
import { BridgeManager } from "./bridge.ts";
import { GiraProductHost } from "./host.ts";
import { FileStores } from "./persistence/stores.ts";
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../");

function cookieHeader(response: Response): { cookie: string; csrf: string } {
  const parts = response.headers.getSetCookie?.() ?? [];
  const map = new Map<string, string>();
  for (const part of parts) {
    const [pair] = part.split(";");
    const [name, ...rest] = (pair ?? "").split("=");
    if (name) {
      map.set(name.trim(), rest.join("="));
    }
  }
  const csrf = map.get(CSRF_COOKIE) ?? "";
  const cookie = [...map.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
  return { cookie, csrf };
}

async function setupSession(app: ReturnType<typeof createApp>) {
  const status = await app.request("/api/v1/auth/status");
  const { cookie, csrf } = cookieHeader(status);
  const setup = await app.request("/api/v1/auth/setup", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
      "X-CSRF-Token": csrf,
      Origin: "http://127.0.0.1:8787",
    },
    body: JSON.stringify({
      username: "admin",
      password: "super-secret",
      passwordConfirm: "super-secret",
    }),
  });
  expect(setup.status).toBe(200);
  const next = cookieHeader(setup);
  const merged = [cookie, next.cookie].filter(Boolean).join("; ");
  const csrfToken = next.csrf || csrf;
  return {
    cookie: merged,
    csrf: csrfToken,
    headers: {
      Cookie: merged,
      "X-CSRF-Token": csrfToken,
      Origin: "http://127.0.0.1:8787",
      "Content-Type": "application/json",
    },
  };
}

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

describe("embedded and standalone product host", () => {
  const fake = new FakeHomeServer({
    projectXml: readFileSync(
      join(root, "fixtures/projects/synthetic/qc-client-project.xml"),
      "utf8",
    ),
    templatesXml: readFileSync(
      join(root, "fixtures/projects/synthetic/client-templates.xml"),
      "utf8",
    ),
    values: { "2242": { value: 1 } },
  });

  afterAll(async () => {
    await fake.stop();
  });

  it("starts the host, authenticates, configures the HomeServer, and accepts a WebSocket", async () => {
    const info = await fake.start();
    const dir = await mkdtemp(join(tmpdir(), "gira-host-"));
    const host = new GiraProductHost({
      dataDir: dir,
      bind: "127.0.0.1",
      port: 0,
      mode: "homebridge",
      logger: silentLogger,
    });
    const started = await host.start();
    const origin = `http://127.0.0.1:${started.port}`;

    const statusRes = await fetch(`${origin}/api/v1/auth/status`);
    const anon = cookieHeader(statusRes);
    const setup = await fetch(`${origin}/api/v1/auth/setup`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: anon.cookie,
        "X-CSRF-Token": anon.csrf,
        Origin: origin,
      },
      body: JSON.stringify({
        username: "admin",
        password: "super-secret",
        passwordConfirm: "super-secret",
      }),
    });
    expect(setup.status).toBe(200);
    const authed = cookieHeader(setup);
    const cookie = [anon.cookie, authed.cookie].filter(Boolean).join("; ");
    const csrf = authed.csrf || anon.csrf;

    const unauth = await fetch(`${origin}/api/v1/devices`);
    expect(unauth.status).toBe(401);

    const put = await fetch(`${origin}/api/v1/connections`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookie,
        "X-CSRF-Token": csrf,
        Origin: origin,
      },
      body: JSON.stringify({
        name: "Lab",
        host: info.host,
        port: info.port,
        username: fake.username,
        password: fake.password,
        tls: { fingerprintSha256: info.fingerprint },
        rest: { enabled: true, clientId: "lab" },
        primary: true,
      }),
    });
    expect(put.status).toBe(200);

    const devices = await fetch(`${origin}/api/v1/devices`, {
      headers: { Cookie: cookie, Origin: origin },
    });
    expect(devices.status).toBe(200);
    const list = (await devices.json()) as Array<{
      id: string;
      capabilities: Array<{ id: string; writable: boolean }>;
    }>;
    expect(list.some((item) => item.id === "hs:device:101")).toBe(true);
    expect(list.some((item) => item.id === "hs:device:110")).toBe(false);
    expect(list.some((item) => item.id === "hs:device:114")).toBe(false);

    const roomsRes = await fetch(`${origin}/api/v1/rooms`, {
      headers: { Cookie: cookie, Origin: origin },
    });
    expect(roomsRes.status).toBe(200);
    const rooms = (await roomsRes.json()) as Array<{ name: string; floorId: string }>;
    expect(rooms.some((room) => room.name === "Lab")).toBe(true);

    const projectRes = await fetch(`${origin}/api/v1/project`, {
      headers: { Cookie: cookie, Origin: origin },
    });
    expect(projectRes.status).toBe(200);
    const project = (await projectRes.json()) as {
      rooms: Array<{ groupMask: string }>;
      placements: Array<{ groupMask: string }>;
    };
    expect(typeof project.rooms[0]?.groupMask).toBe("string");
    expect(typeof project.placements[0]?.groupMask).toBe("string");

    const light = list.find((item) => item.id === "hs:device:101");
    const onCap = light?.capabilities.find((item) => item.writable);
    expect(onCap).toBeDefined();
    const write = await fetch(
      `${origin}/api/v1/devices/hs:device:101/capabilities/${encodeURIComponent(onCap!.id)}`,
      {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
          "X-CSRF-Token": csrf,
          Origin: origin,
        },
        body: JSON.stringify({ value: 0 }),
      },
    );
    expect(write.status).toBe(200);

    const diag = await fetch(`${origin}/api/v1/diagnostics`, {
      headers: { Cookie: cookie, Origin: origin },
    });
    const diagnostics = (await diag.json()) as {
      projectId?: string;
      designId?: string;
      restAvailable?: boolean;
    };
    expect(diagnostics.projectId).toBe("synthetic-project-1");
    expect(diagnostics.designId).toBe("4");
    expect(diagnostics.restAvailable).toBe(true);
    expect(JSON.stringify(diagnostics)).not.toContain("lab-pass");
    expect(JSON.stringify(diagnostics)).not.toContain("synthetic-session-key");
    expect(JSON.stringify(diagnostics)).not.toContain("rest-token-lab");

    await expect(
      new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${started.port}/api/v1/ws`, {
          origin: "https://evil.example",
        });
        ws.once("open", () => {
          ws.close();
          reject(new Error("foreign origin websocket should not open"));
        });
        ws.once("unexpected-response", () => resolve());
        ws.once("error", () => resolve());
      }),
    ).resolves.toBeUndefined();

    await expect(
      new Promise<void>((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${started.port}/api/v1/ws`);
        ws.once("open", () => {
          ws.close();
          reject(new Error("unauthenticated websocket should not open"));
        });
        ws.once("unexpected-response", () => resolve());
        ws.once("error", () => resolve());
      }),
    ).resolves.toBeUndefined();

    await new Promise<void>((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${started.port}/api/v1/ws`, {
        headers: { Cookie: cookie, Origin: origin },
      });
      ws.once("message", (data) => {
        const buffer = Buffer.isBuffer(data)
          ? data
          : Array.isArray(data)
            ? Buffer.concat(data)
            : Buffer.from(data as ArrayBuffer);
        const parsed = JSON.parse(buffer.toString("utf8")) as { type: string };
        expect(parsed.type).toBe("connection");
        ws.close();
        resolve();
      });
      ws.once("error", reject);
    });

    await host.stop();
  });
});

describe("connection test and delete", () => {
  const fake = new FakeHomeServer({
    projectXml: readFileSync(
      join(root, "fixtures/projects/synthetic/qc-client-project.xml"),
      "utf8",
    ),
    templatesXml: readFileSync(
      join(root, "fixtures/projects/synthetic/client-templates.xml"),
      "utf8",
    ),
    values: { "2242": { value: 1 } },
  });

  afterAll(async () => {
    await fake.stop();
  });

  it("tests without persisting, then saves, then deletes", async () => {
    const info = await fake.start();
    const dir = await mkdtemp(join(tmpdir(), "gira-conn-"));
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
    const session = await setupSession(app);
    const payload = {
      name: "Lab",
      host: info.host,
      port: info.port,
      username: fake.username,
      password: fake.password,
      tls: { fingerprintSha256: info.fingerprint },
      primary: true,
    };

    const tested = await app.request("/api/v1/connections/test", {
      method: "POST",
      headers: session.headers,
      body: JSON.stringify(payload),
    });
    expect(tested.status).toBe(200);
    const testBody = (await tested.json()) as {
      ok: boolean;
      designId?: string;
      deviceCount: number;
    };
    expect(testBody.ok).toBe(true);
    expect(testBody.designId).toBe("4");
    expect(testBody.deviceCount).toBeGreaterThan(0);
    expect((await stores.config.load()).connections).toEqual([]);

    const saved = await app.request("/api/v1/connections", {
      method: "PUT",
      headers: session.headers,
      body: JSON.stringify(payload),
    });
    expect(saved.status).toBe(200);
    const savedBody = (await saved.json()) as { id: string };
    const listed = await app.request("/api/v1/connections", { headers: session.headers });
    expect(((await listed.json()) as Array<{ id: string }>).map((item) => item.id)).toEqual([
      savedBody.id,
    ]);
    expect(bridge.primary()?.config.id).toBe(savedBody.id);

    const missing = await app.request("/api/v1/connections/does-not-exist", {
      method: "DELETE",
      headers: session.headers,
    });
    expect(missing.status).toBe(404);

    const deleted = await app.request(`/api/v1/connections/${savedBody.id}`, {
      method: "DELETE",
      headers: session.headers,
    });
    expect(deleted.status).toBe(200);
    expect((await stores.config.load()).connections).toEqual([]);
    expect((await stores.secrets.load()).passwords[savedBody.id]).toBeUndefined();
    expect(bridge.primary()).toBeUndefined();
  });
});
