import { mkdtemp } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vite-plus/test";
import type { SettingsResponse } from "@gira-hs/api-contract";
import { silentLogger } from "@gira-hs/model";
import { CSRF_COOKIE } from "./app.ts";
import { GiraProductHost } from "./host.ts";

function cookies(response: Response, jar: Map<string, string>): void {
  for (const part of response.headers.getSetCookie?.() ?? []) {
    const [pair] = part.split(";");
    const [name, ...rest] = (pair ?? "").split("=");
    if (name) jar.set(name.trim(), rest.join("="));
  }
}

async function freePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function waitFor(check: () => Promise<boolean>, timeoutMs = 5000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Timed out");
}

describe("settings API", () => {
  const hosts: GiraProductHost[] = [];
  afterAll(async () => {
    for (const host of hosts) await host.stop();
  });

  it("reads and saves settings, gates MCP, and rebinds the server at runtime", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gira-settings-"));
    const host = new GiraProductHost({
      dataDir: dir,
      bind: "127.0.0.1",
      port: 0,
      distribution: "standalone",
      logger: silentLogger,
    });
    hosts.push(host);
    const started = await host.start();
    let origin = `http://127.0.0.1:${started.port}`;

    const jar = new Map<string, string>();
    const headers = () => ({
      Cookie: [...jar].map(([name, value]) => `${name}=${value}`).join("; "),
      "X-CSRF-Token": jar.get(CSRF_COOKIE) ?? "",
      Origin: origin,
      "Content-Type": "application/json",
    });
    cookies(await fetch(`${origin}/api/v1/auth/status`), jar);
    const setup = await fetch(`${origin}/api/v1/auth/setup`, {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        username: "admin",
        password: "super-secret",
        passwordConfirm: "super-secret",
      }),
    });
    expect(setup.status).toBe(200);
    cookies(setup, jar);

    const initial = (await (
      await fetch(`${origin}/api/v1/settings`, { headers: headers() })
    ).json()) as SettingsResponse;
    expect(initial.network.activePort).toBe(started.port);
    expect(initial.network.sources.port).toBe("option");
    expect(initial.mcp.enabled).toBe(true);
    expect(initial.server.distribution).toBe("standalone");

    // Invalid input is rejected.
    const bad = await fetch(`${origin}/api/v1/settings`, {
      method: "PUT",
      headers: headers(),
      body: JSON.stringify({ network: { bind: "not-an-ip", port: 80 } }),
    });
    expect(bad.status).toBe(400);

    // MCP toggle takes effect immediately.
    const mcpOff = await fetch(`${origin}/api/v1/settings`, {
      method: "PUT",
      headers: headers(),
      body: JSON.stringify({ mcp: { enabled: false } }),
    });
    expect(((await mcpOff.json()) as SettingsResponse).mcp.enabled).toBe(false);
    const mcp = await fetch(`${origin}/mcp`, { method: "POST", body: "{}" });
    expect(mcp.status).toBe(503);

    // Save a new port, apply it, and the server moves without a process restart.
    const nextPort = await freePort();
    const saved = (await (
      await fetch(`${origin}/api/v1/settings`, {
        method: "PUT",
        headers: headers(),
        body: JSON.stringify({ network: { bind: "127.0.0.1", port: nextPort } }),
      })
    ).json()) as SettingsResponse;
    expect(saved.network.port).toBe(nextPort);
    expect(saved.network.activePort).toBe(started.port);

    const apply = await fetch(`${origin}/api/v1/settings/network/apply`, {
      method: "POST",
      headers: headers(),
    });
    expect(apply.status).toBe(200);

    const nextOrigin = `http://127.0.0.1:${nextPort}`;
    await waitFor(async () => {
      try {
        return (await fetch(`${nextOrigin}/api/v1/auth/status`)).ok;
      } catch {
        return false;
      }
    });
    origin = nextOrigin;
    expect(host.port).toBe(nextPort);
    await expect(fetch(`http://127.0.0.1:${started.port}/api/v1/auth/status`)).rejects.toThrow(
      "fetch failed",
    );

    const after = (await (
      await fetch(`${origin}/api/v1/settings`, { headers: headers() })
    ).json()) as SettingsResponse;
    expect(after.network.activePort).toBe(nextPort);
    expect(after.network.lastError).toBeUndefined();
  });
});
