import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { silentLogger } from "@gira-hs/model";
import { CSRF_COOKIE, createApp, SetupGate } from "./app.ts";
import { BridgeManager } from "./bridge.ts";
import { FileStores } from "./persistence/stores.ts";
import { createApiKey } from "./persistence/api-keys.ts";
import { IntegrationRegistry } from "./integrations/registry.ts";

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
  const next = cookieHeader(setup);
  return {
    headers: {
      Cookie: [cookie, next.cookie].filter(Boolean).join("; "),
      "X-CSRF-Token": next.csrf || csrf,
      Origin: "http://127.0.0.1:8787",
      "Content-Type": "application/json",
    },
  };
}

describe("host and api key HTTP", () => {
  it("exposes distribution, creates hashed keys, and enforces scopes", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gira-hostapi-"));
    const stores = new FileStores(dir);
    const registry = new IntegrationRegistry("homebridge", [
      { id: "homebridge", version: "0.2.0" },
    ]);
    const app = createApp({
      bridge: new BridgeManager(silentLogger),
      stores,
      bind: "127.0.0.1",
      port: 8787,
      mode: "homebridge",
      distribution: "homebridge",
      version: "0.2.0",
      registry,
      setupGate: new SetupGate(),
    });
    const session = await setupSession(app);
    const host = await app.request("/api/v1/host", { headers: session.headers });
    expect(host.status).toBe(200);
    const hostBody = (await host.json()) as {
      distribution: string;
      version: string;
      integrations: Array<{ id: string; connection: string; status: string }>;
    };
    expect(hostBody.distribution).toBe("homebridge");
    expect(hostBody.version).toBe("0.2.0");
    expect(hostBody.integrations[0]).toMatchObject({
      id: "homebridge",
      connection: "embedded",
      status: "active",
    });

    const created = await app.request("/api/v1/api-keys", {
      method: "POST",
      headers: session.headers,
      body: JSON.stringify({ name: "reader", scopes: ["devices:read"], preset: "custom" }),
    });
    expect(created.status).toBe(201);
    const createdBody = (await created.json()) as { token: string; id: string };
    expect(createdBody.token.startsWith("gira_")).toBe(true);
    expect(JSON.stringify(await stores.secrets.load())).not.toContain(createdBody.token);

    const listed = await app.request("/api/v1/api-keys", { headers: session.headers });
    const listBody = (await listed.json()) as { items: Array<{ prefix: string; token?: string }> };
    expect(listBody.items[0]?.token).toBeUndefined();
    expect(listBody.items[0]?.prefix.startsWith("gira_")).toBe(true);

    const readerHeaders = {
      Authorization: `Bearer ${createdBody.token}`,
      Origin: "http://127.0.0.1:8787",
    };
    expect((await app.request("/api/v1/devices", { headers: readerHeaders })).status).toBe(200);
    expect(
      (
        await app.request("/api/v1/devices/x/capabilities/on", {
          method: "PUT",
          headers: { ...readerHeaders, "Content-Type": "application/json" },
          body: JSON.stringify({ value: 1 }),
        })
      ).status,
    ).toBe(403);

    const writer = await createApiKey(stores, { name: "writer", scopes: ["devices:write"] });
    expect(
      (
        await app.request("/api/v1/devices", {
          headers: { Authorization: `Bearer ${writer.token}`, Origin: "http://127.0.0.1:8787" },
        })
      ).status,
    ).toBe(403);
  });
});
