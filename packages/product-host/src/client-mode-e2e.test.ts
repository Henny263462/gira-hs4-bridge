import { mkdtemp, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocket } from "ws";
import { createGiraClient } from "@gira-hs/sdk";
import type { WsEvent } from "@gira-hs/api-contract";
import { afterAll, describe, expect, it } from "vite-plus/test";
import { silentLogger } from "@gira-hs/model";
import { FakeHomeServer } from "@gira-hs/protocol";
import { CSRF_COOKIE } from "./app.ts";
import { GiraProductHost, type GiraProductHostOptions } from "./host.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../");

function cookies(response: Response): Map<string, string> {
  const map = new Map<string, string>();
  for (const part of response.headers.getSetCookie?.() ?? []) {
    const [pair] = part.split(";");
    const [name, ...rest] = (pair ?? "").split("=");
    if (name) map.set(name.trim(), rest.join("="));
  }
  return map;
}

/** Create the admin user on a fresh host and return headers for its session. */
async function adminSession(origin: string): Promise<Record<string, string>> {
  const jar = cookies(await fetch(`${origin}/api/v1/auth/status`));
  const header = () => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");
  const setup = await fetch(`${origin}/api/v1/auth/setup`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: header(),
      "X-CSRF-Token": jar.get(CSRF_COOKIE) ?? "",
      Origin: origin,
    },
    body: JSON.stringify({
      username: "admin",
      password: "super-secret",
      passwordConfirm: "super-secret",
    }),
  });
  expect(setup.status).toBe(200);
  for (const [k, v] of cookies(setup)) jar.set(k, v);
  return {
    "Content-Type": "application/json",
    Cookie: header(),
    "X-CSRF-Token": jar.get(CSRF_COOKIE) ?? "",
    Origin: origin,
  };
}

async function startHost(options: Partial<GiraProductHostOptions>) {
  const host = new GiraProductHost({
    dataDir: await mkdtemp(join(tmpdir(), "gira-instance-")),
    bind: "127.0.0.1",
    port: 0,
    version: "0.1.0",
    logger: silentLogger,
    ...options,
  });
  const { port } = await host.start();
  return { host, origin: `http://127.0.0.1:${port}` };
}

describe("client mode", () => {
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
  const hosts: GiraProductHost[] = [];

  afterAll(async () => {
    for (const host of hosts.reverse()) await host.stop();
    await fake.stop();
  });

  it("hosts its own UI and login and forwards devices, writes and events", async () => {
    const info = await fake.start();

    // Server instance that owns the HomeServer connection.
    const server = await startHost({ distribution: "standalone" });
    hosts.push(server.host);
    const serverAdmin = await adminSession(server.origin);
    const connect = await fetch(`${server.origin}/api/v1/connections`, {
      method: "PUT",
      headers: serverAdmin,
      body: JSON.stringify({
        name: "Lab",
        host: info.host,
        port: info.port,
        username: fake.username,
        password: fake.password,
        tls: { fingerprintSha256: info.fingerprint },
        primary: true,
      }),
    });
    expect(connect.status).toBe(200);
    const keyRes = await fetch(`${server.origin}/api/v1/api-keys`, {
      method: "POST",
      headers: serverAdmin,
      body: JSON.stringify({ name: "homebridge client", preset: "full-access", scopes: ["admin"] }),
    });
    expect(keyRes.status).toBe(201);
    const apiKey = ((await keyRes.json()) as { token: string }).token;

    // Client instance configured through the platform (like Homebridge config.json).
    const webDir = await mkdtemp(join(tmpdir(), "gira-web-"));
    await writeFile(join(webDir, "index.html"), "<!doctype html><title>Gira UI</title>");
    const client = await startHost({
      distribution: "homebridge",
      instanceMode: "client",
      remote: { url: server.origin, apiKey },
      webDir,
    });
    hosts.push(client.host);

    const page = await fetch(`${client.origin}/devices`);
    expect(await page.text()).toContain("Gira UI");

    const anonStatus = (await (await fetch(`${client.origin}/api/v1/auth/status`)).json()) as {
      instanceMode: string;
      distribution: string;
      setupRequired: boolean;
    };
    expect(anonStatus).toMatchObject({
      instanceMode: "client",
      distribution: "homebridge",
      setupRequired: true,
    });

    // Forwarded calls still need a local login.
    expect((await fetch(`${client.origin}/api/v1/devices`)).status).toBe(401);
    const admin = await adminSession(client.origin);

    const devices = (await (
      await fetch(`${client.origin}/api/v1/devices`, { headers: admin })
    ).json()) as Array<{ id: string }>;
    expect(devices.some((item) => item.id === "hs:device:101")).toBe(true);

    const status = (await (
      await fetch(`${client.origin}/api/v1/status`, { headers: admin })
    ).json()) as {
      status: string;
      instanceMode: string;
      distribution: string;
    };
    expect(status).toMatchObject({
      status: "ready",
      instanceMode: "client",
      distribution: "homebridge",
    });

    const instance = (await (
      await fetch(`${client.origin}/api/v1/instance`, { headers: admin })
    ).json()) as { mode: string; source: string; remote: { ok: boolean; admin: boolean } };
    expect(instance).toMatchObject({ mode: "client", source: "platform" });
    expect(instance.remote).toMatchObject({ ok: true, admin: true });

    // Platform-managed targets cannot be changed from the UI.
    const locked = await fetch(`${client.origin}/api/v1/instance`, {
      method: "PUT",
      headers: admin,
      body: JSON.stringify({ url: server.origin, apiKey }),
    });
    expect(locked.status).toBe(409);

    // Live events from the server arrive through the client's own socket.
    const ws = new WebSocket(`${client.origin.replace("http", "ws")}/api/v1/ws`, {
      headers: { Cookie: admin.Cookie, Origin: client.origin },
    });
    const events: Array<{ type: string; payload?: Record<string, unknown> }> = [];
    ws.on("message", (data) => events.push(JSON.parse(String(data as Buffer))));
    await new Promise((resolve, reject) => {
      ws.once("open", resolve);
      ws.once("error", reject);
    });
    await waitFor(() => events.some((event) => event.type === "connection"));

    const write = await fetch(`${client.origin}/api/v1/devices/hs:device:101/capabilities/on`, {
      method: "PUT",
      headers: admin,
      body: JSON.stringify({ value: false }),
    });
    expect(write.status).toBe(200);
    await waitFor(() => events.some((event) => event.type === "activity"));
    const activity = events.find((event) => event.type === "activity");
    expect(activity?.payload).toMatchObject({ kind: "command", deviceId: "hs:device:101" });
    ws.close();

    // Activity is kept by the server; the client shows it through the proxy.
    const history = (await (
      await fetch(`${client.origin}/api/v1/activity?deviceId=hs:device:101`, { headers: admin })
    ).json()) as { items: unknown[] };
    expect(history.items.length).toBeGreaterThan(0);

    // MCP lives on the server only.
    expect((await fetch(`${client.origin}/mcp`, { method: "POST" })).status).toBe(503);

    // A client without platform config is set up from the UI.
    const blank = await startHost({ distribution: "iobroker", instanceMode: "client" });
    hosts.push(blank.host);
    const blankAdmin = await adminSession(blank.origin);
    const offline = (await (
      await fetch(`${blank.origin}/api/v1/status`, { headers: blankAdmin })
    ).json()) as { status: string; lastError: string };
    expect(offline.status).toBe("disconnected");
    expect((await fetch(`${blank.origin}/api/v1/devices`, { headers: blankAdmin })).status).toBe(
      503,
    );
    const badKey = await fetch(`${blank.origin}/api/v1/instance/test`, {
      method: "POST",
      headers: blankAdmin,
      body: JSON.stringify({ url: server.origin, apiKey: "gira_wrong" }),
    });
    expect(((await badKey.json()) as { ok: boolean }).ok).toBe(false);
    const saved = await fetch(`${blank.origin}/api/v1/instance`, {
      method: "PUT",
      headers: blankAdmin,
      body: JSON.stringify({ url: server.origin.replace("http://", ""), apiKey }),
    });
    expect(saved.status).toBe(200);
    expect(((await saved.json()) as { source: string; remoteUrl: string }).remoteUrl).toBe(
      server.origin,
    );
    const after = (await (
      await fetch(`${blank.origin}/api/v1/devices`, { headers: blankAdmin })
    ).json()) as unknown[];
    expect(after.length).toBe(devices.length);

    // Local API keys authenticate against the client, scopes are enforced here.
    const localKey = await fetch(`${blank.origin}/api/v1/api-keys`, {
      method: "POST",
      headers: blankAdmin,
      body: JSON.stringify({ name: "ro", preset: "read-only", scopes: ["devices:read"] }),
    });
    const readToken = ((await localKey.json()) as { token: string }).token;
    const bearer = { Authorization: `Bearer ${readToken}`, "Content-Type": "application/json" };
    expect((await fetch(`${blank.origin}/api/v1/devices`, { headers: bearer })).status).toBe(200);
    const denied = await fetch(`${blank.origin}/api/v1/devices/hs:device:101/capabilities/on`, {
      method: "PUT",
      headers: bearer,
      body: JSON.stringify({ value: true }),
    });
    expect(denied.status).toBe(403);

    // The public SDK works against a client instance with a key issued by that client.
    const sdkKey = await fetch(`${client.origin}/api/v1/api-keys`, {
      method: "POST",
      headers: admin,
      body: JSON.stringify({ name: "sdk", preset: "full-access", scopes: ["admin"] }),
    });
    expect(sdkKey.status).toBe(201);
    const gira = createGiraClient({
      baseUrl: client.origin,
      apiKey: ((await sdkKey.json()) as { token: string }).token,
    });
    expect(await gira.status.get()).toMatchObject({ status: "ready", instanceMode: "client" });
    expect((await gira.host.get()).instanceMode).toBe("client");
    expect((await gira.rooms.list()).length).toBeGreaterThan(0);
    expect((await gira.devices.list()).length).toBe(devices.length);
    expect((await gira.devices.get("hs:device:101")).id).toBe("hs:device:101");
    expect((await gira.devices.getState("hs:device:101")).deviceId).toBe("hs:device:101");
    expect((await gira.integrations.list()).items.length).toBeGreaterThan(0);
    expect(await gira.diagnostics.get()).toBeTruthy();
    const sdkEvents: WsEvent[] = [];
    const unsubscribe = gira.events.subscribe((event) => sdkEvents.push(event));
    await waitFor(() => sdkEvents.some((event) => event.type === "connection"));
    await gira.devices.setCapability("hs:device:101", "on", true);
    await waitFor(() =>
      sdkEvents.some(
        (event) => event.type === "activity" && event.payload.deviceId === "hs:device:101",
      ),
    );
    unsubscribe();

    const states = await gira.devices.states();
    expect(states.length).toBe(devices.length);
    expect(states.find((item) => item.deviceId === "hs:device:101")?.values).toBeTruthy();
    const deviceHistory = await gira.activity.list({
      deviceId: "hs:device:101",
      kinds: ["command"],
    });
    expect(deviceHistory.items.length).toBeGreaterThan(0);
    expect(deviceHistory.items.every((item) => item.deviceId === "hs:device:101")).toBe(true);
    expect(await gira.instance.get()).toMatchObject({ mode: "client", source: "platform" });
    expect(await gira.instance.test({ url: server.origin, apiKey })).toMatchObject({ ok: true });
    await expect(gira.instance.set({ url: server.origin, apiKey })).rejects.toMatchObject({
      status: 409,
    });
    const serverGira = createGiraClient({ baseUrl: server.origin, apiKey });
    expect((await serverGira.instance.get({ probe: false })).mode).toBe("server");
  }, 30_000);
});

async function waitFor(check: () => boolean, timeoutMs = 5000): Promise<void> {
  const until = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > until) throw new Error("Timed out waiting for condition");
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}
