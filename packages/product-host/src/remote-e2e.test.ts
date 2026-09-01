import { mkdtemp } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vite-plus/test";
import { RemoteBridgeSource } from "@gira-hs/integration-sdk";
import { createGiraClient } from "@gira-hs/sdk";
import { silentLogger } from "@gira-hs/model";
import { FakeHomeServer } from "@gira-hs/protocol";
import { GiraProductHost } from "./host.ts";
import { CSRF_COOKIE } from "./app.ts";
import { executeMcpTool } from "@gira-hs/mcp";
import { EmbeddedBridgeSource } from "@gira-hs/integration-sdk";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../");

function cookieHeader(response: Response): { cookie: string; csrf: string } {
  const parts = response.headers.getSetCookie?.() ?? [];
  const map = new Map<string, string>();
  for (const part of parts) {
    const [pair] = part.split(";");
    const [name, ...rest] = (pair ?? "").split("=");
    if (name) map.set(name.trim(), rest.join("="));
  }
  return {
    csrf: map.get(CSRF_COOKIE) ?? "",
    cookie: [...map.entries()].map(([name, value]) => `${name}=${value}`).join("; "),
  };
}

describe("remote consumer e2e", () => {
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

  it("serves SDK, RemoteBridgeSource, and MCP over the public API", async () => {
    const info = await fake.start();
    const dir = await mkdtemp(join(tmpdir(), "gira-remote-"));
    const host = new GiraProductHost({
      dataDir: dir,
      bind: "127.0.0.1",
      port: 0,
      distribution: "standalone",
      version: "0.1.0",
      embeddedIntegrations: [{ id: "homekit", version: "0.1.0" }],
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
    const authed = cookieHeader(setup);
    const cookie = [anon.cookie, authed.cookie].filter(Boolean).join("; ");
    const csrf = authed.csrf || anon.csrf;
    const sessionHeaders = {
      "Content-Type": "application/json",
      Cookie: cookie,
      "X-CSRF-Token": csrf,
      Origin: origin,
    };
    const put = await fetch(`${origin}/api/v1/connections`, {
      method: "PUT",
      headers: sessionHeaders,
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
    expect(put.status).toBe(200);

    const hostInfo = await fetch(`${origin}/api/v1/host`, { headers: sessionHeaders });
    expect(((await hostInfo.json()) as { distribution: string }).distribution).toBe("standalone");

    const keyRes = await fetch(`${origin}/api/v1/api-keys`, {
      method: "POST",
      headers: sessionHeaders,
      body: JSON.stringify({
        name: "sdk",
        preset: "mcp",
        scopes: ["mcp", "mcp:read", "mcp:write", "devices:read", "devices:write", "rooms:read"],
      }),
    });
    expect(keyRes.status).toBe(201);
    const token = ((await keyRes.json()) as { token: string }).token;

    const readOnlyRes = await fetch(`${origin}/api/v1/api-keys`, {
      method: "POST",
      headers: sessionHeaders,
      body: JSON.stringify({ name: "ro", preset: "read-only", scopes: ["devices:read"] }),
    });
    const readToken = ((await readOnlyRes.json()) as { token: string }).token;

    const gira = createGiraClient({ baseUrl: origin, apiKey: token });
    const devices = await gira.devices.list();
    expect(devices.some((item) => item.id === "hs:device:101")).toBe(true);
    await gira.devices.setCapability("hs:device:101", "on", 0);

    const remote = new RemoteBridgeSource({ baseUrl: origin, apiKey: token });
    await remote.start();
    const remoteDevices = await remote.getDevices();
    expect(remoteDevices.length).toBeGreaterThan(0);
    await remote.setCapability("hs:device:101", "on", 1);
    await remote.stop();

    const embedded = new EmbeddedBridgeSource({
      getRuntime: () => host.primary(),
      subscribe: (listener) => host.subscribe((_id, event) => listener(event as never)),
    });
    expect(
      ((await executeMcpTool(embedded, "list_devices", {})) as unknown[]).length,
    ).toBeGreaterThan(0);

    const unauth = await fetch(`${origin}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
    });
    expect(unauth.status).toBe(401);

    const forbidden = await fetch(`${origin}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${readToken}` },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
    });
    expect(forbidden.status).toBe(403);

    const mcpReadRes = await fetch(`${origin}/api/v1/api-keys`, {
      method: "POST",
      headers: sessionHeaders,
      body: JSON.stringify({
        name: "mcp-read",
        scopes: ["mcp:read", "devices:read", "rooms:read"],
      }),
    });
    const mcpReadToken = ((await mcpReadRes.json()) as { token: string }).token;
    const mcpReadOk = await fetch(`${origin}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${mcpReadToken}` },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "test", version: "0" },
        },
      }),
    });
    expect(mcpReadOk.status).not.toBe(401);
    expect(mcpReadOk.status).not.toBe(403);

    const mcpOk = await fetch(`${origin}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2024-11-05",
          capabilities: {},
          clientInfo: { name: "test", version: "0" },
        },
      }),
    });
    expect(mcpOk.status).not.toBe(401);
    expect(mcpOk.status).not.toBe(403);

    await host.stop();
  });
});
