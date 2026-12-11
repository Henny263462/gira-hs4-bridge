import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vite-plus/test";
import type { Logger } from "@gira-hs/model";
import { CSRF_COOKIE, SetupGate } from "./app.ts";
import { GiraProductHost } from "./host.ts";

function captureLogger(lines: string[]): Logger {
  const log = (message: string, meta?: Record<string, unknown>) => {
    lines.push(`${message} ${JSON.stringify(meta ?? {})}`);
  };
  const logger: Logger = {
    debug: log,
    info: log,
    warn: log,
    error: log,
    trace: log,
    child: () => logger,
  };
  return logger;
}

describe("setup code", () => {
  const hosts: GiraProductHost[] = [];
  afterAll(async () => {
    for (const host of hosts) await host.stop();
  });

  it("normalizes and verifies codes", () => {
    const gate = new SetupGate("abcd2345");
    expect(gate.code).toBe("ABCD-2345");
    expect(gate.verify("abcd 2345")).toBe(true);
    expect(gate.verify("ABCD-2346")).toBe(false);
    expect(gate.verify(undefined)).toBe(false);
    expect(new SetupGate().code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  });

  it("requires the logged code for setup from another device", async () => {
    const lines: string[] = [];
    const host = new GiraProductHost({
      dataDir: await mkdtemp(join(tmpdir(), "gira-setup-code-")),
      bind: "127.0.0.1",
      port: 0,
      trustProxy: true,
      logger: captureLogger(lines),
    });
    hosts.push(host);
    const { port } = await host.start();
    const origin = `http://127.0.0.1:${port}`;
    const code = /Setup code: ([A-Z0-9]{4}-[A-Z0-9]{4})/.exec(lines.join("\n"))?.[1];
    expect(code).toBeDefined();

    const remote = { "X-Forwarded-For": "192.168.1.50" };
    const status = await fetch(`${origin}/api/v1/auth/status`, { headers: remote });
    expect(await status.json()).toMatchObject({ setupRequired: true, setupCodeRequired: true });
    const csrf =
      new RegExp(`${CSRF_COOKIE}=([^;]+)`).exec(status.headers.get("set-cookie") ?? "")?.[1] ?? "";
    const setup = (setupCode?: string) =>
      fetch(`${origin}/api/v1/auth/setup`, {
        method: "POST",
        headers: {
          ...remote,
          "Content-Type": "application/json",
          Cookie: `${CSRF_COOKIE}=${csrf}`,
          "X-CSRF-Token": csrf,
          Origin: origin,
        },
        body: JSON.stringify({
          username: "admin",
          password: "super-secret",
          passwordConfirm: "super-secret",
          setupCode,
        }),
      });

    expect((await setup()).status).toBe(403);
    expect((await setup("WRON-GCOD")).status).toBe(403);
    expect((await setup(code?.toLowerCase())).status).toBe(200);

    const local = await (await fetch(`${origin}/api/v1/auth/status`)).json();
    expect(local).toMatchObject({ setupRequired: false, setupCodeRequired: false });
  });
});
