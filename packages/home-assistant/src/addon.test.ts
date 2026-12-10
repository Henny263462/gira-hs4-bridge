import { mkdtemp, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vite-plus/test";
import { createApiKey, GiraProductHost } from "@gira-hs/product-host";
import { FakeHomeServer } from "@gira-hs/protocol";
import { readOptions, startAddon } from "./addon.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../");

describe("Home Assistant add-on", () => {
  const cleanups: Array<() => Promise<unknown>> = [];
  afterAll(async () => {
    for (const cleanup of cleanups.reverse()) await cleanup();
  });

  it("reads /data/options.json and tolerates a missing file", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gira-ha-opt-"));
    const file = join(dir, "options.json");
    await writeFile(file, JSON.stringify({ mode: "client", server_url: "http://x:8787" }));
    expect(readOptions(file)).toEqual({ mode: "client", server_url: "http://x:8787" });
    expect(readOptions(join(dir, "missing.json"))).toEqual({});
  });

  it("runs as server and as client of that server", async () => {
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
    const info = await fake.start();
    cleanups.push(() => fake.stop());

    const server = await startAddon({
      options: { mode: "server" },
      dataDir: await mkdtemp(join(tmpdir(), "gira-ha-server-")),
      bind: "127.0.0.1",
      port: 0,
    });
    cleanups.push(() => server.stop());
    await server.migrateLegacyConnection({
      host: info.host,
      port: info.port,
      username: fake.username,
      password: fake.password,
      tls: { fingerprint: info.fingerprint },
    });
    await server.restoreConnections();
    expect(server.distribution).toBe("home-assistant");
    expect(server.instance.mode).toBe("server");
    expect(server.primary()?.devices.length).toBeGreaterThan(0);

    await server.stores.auth.save({
      users: [
        {
          id: "u",
          username: "admin",
          passwordHash: "x",
          role: "admin",
          createdAt: "",
          updatedAt: "",
        },
      ],
    });
    const { token } = await createApiKey(server.stores, { name: "ha", scopes: ["devices:read"] });
    const states = await fetch(`http://127.0.0.1:${server.port}/api/v1/states`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const body = (await states.json()) as Array<{
      deviceId: string;
      values: Record<string, unknown>;
    }>;
    expect(body.length).toBe(server.primary()?.devices.length);

    const { token: adminKey } = await createApiKey(server.stores, {
      name: "client",
      scopes: ["admin"],
    });
    const client: GiraProductHost = await startAddon({
      options: {
        mode: "client",
        server_url: `http://127.0.0.1:${server.port}`,
        server_api_key: adminKey,
      },
      dataDir: await mkdtemp(join(tmpdir(), "gira-ha-client-")),
      bind: "127.0.0.1",
      port: 0,
    });
    cleanups.push(() => client.stop());
    expect(client.instance.source).toBe("platform");
    expect(client.instance.target()?.url).toBe(`http://127.0.0.1:${server.port}`);
    const status = (await (
      await fetch(`http://127.0.0.1:${client.port}/api/v1/auth/status`)
    ).json()) as {
      distribution: string;
      instanceMode: string;
    };
    expect(status).toMatchObject({ distribution: "home-assistant", instanceMode: "client" });
  }, 30_000);
});
