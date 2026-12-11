import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect } from "vite-plus/test";
import { silentLogger } from "@gira-hs/model";
import { CSRF_COOKIE } from "./app.ts";
import { GiraProductHost, type GiraProductHostOptions } from "./host.ts";

function cookies(response: Response): Map<string, string> {
  const map = new Map<string, string>();
  for (const part of response.headers.getSetCookie?.() ?? []) {
    const [pair] = part.split(";");
    const [name, ...rest] = (pair ?? "").split("=");
    if (name) map.set(name.trim(), rest.join("="));
  }
  return map;
}

export async function adminSession(origin: string): Promise<Record<string, string>> {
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

export async function startHost(options: Partial<GiraProductHostOptions>) {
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

export async function waitFor(check: () => boolean, timeoutMs = 5000): Promise<void> {
  const until = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > until) throw new Error("Timed out waiting for condition");
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}
