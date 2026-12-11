import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WebSocket } from "ws";
import { createGiraClient } from "gira-hs-sdk";
import type { WsEvent } from "@gira-hs/api-contract";
import { afterAll, describe, expect, it } from "vite-plus/test";
import { adminSession, startHost, waitFor } from "./client-mode.test-helpers.ts";
import type { GiraProductHost } from "./host.ts";
import { createFakeHomeServer } from "./host.test-helpers.ts";

describe("client mode", () => {
  const fake = createFakeHomeServer();
  const hosts: GiraProductHost[] = [];

  afterAll(async () => {
    for (const host of hosts.reverse()) await host.stop();
    await fake.stop();
  });

  it("hosts its own UI and login and forwards devices, writes and events", async () => {
    const info = await fake.start();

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

    const locked = await fetch(`${client.origin}/api/v1/instance`, {
      method: "PUT",
      headers: admin,
      body: JSON.stringify({ url: server.origin, apiKey }),
    });
    expect(locked.status).toBe(409);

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

    const history = (await (
      await fetch(`${client.origin}/api/v1/activity?deviceId=hs:device:101`, { headers: admin })
    ).json()) as { items: unknown[] };
    expect(history.items.length).toBeGreaterThan(0);

    expect((await fetch(`${client.origin}/mcp`, { method: "POST" })).status).toBe(503);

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
