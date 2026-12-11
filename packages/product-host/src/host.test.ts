import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vite-plus/test";
import { WebSocket } from "ws";
import { silentLogger } from "@gira-hs/model";
import { GiraProductHost } from "./host.ts";
import { cookieHeader, createFakeHomeServer } from "./host.test-helpers.ts";

describe("embedded and standalone product host", () => {
  const fake = createFakeHomeServer();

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
