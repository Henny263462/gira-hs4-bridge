import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect } from "vite-plus/test";
import { FakeHomeServer } from "@gira-hs/protocol";
import { CSRF_COOKIE, type createApp } from "./app.ts";

export const root = join(dirname(fileURLToPath(import.meta.url)), "../../../");

export function createFakeHomeServer(): FakeHomeServer {
  return new FakeHomeServer({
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
}

export function cookieHeader(response: Response): { cookie: string; csrf: string } {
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

export async function setupSession(app: ReturnType<typeof createApp>) {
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
