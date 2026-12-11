import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vite-plus/test";
import { silentLogger } from "@gira-hs/model";
import { createApp, SetupGate } from "./app.ts";
import { BridgeManager } from "./bridge.ts";
import { createFakeHomeServer, setupSession } from "./host.test-helpers.ts";
import { FileStores } from "./persistence/stores.ts";

describe("connection test and delete", () => {
  const fake = createFakeHomeServer();

  afterAll(async () => {
    await fake.stop();
  });

  it("tests without persisting, then saves, then deletes", async () => {
    const info = await fake.start();
    const dir = await mkdtemp(join(tmpdir(), "gira-conn-"));
    const stores = new FileStores(dir);
    const bridge = new BridgeManager(silentLogger);
    const app = createApp({
      bridge,
      stores,
      bind: "127.0.0.1",
      port: 8787,
      mode: "standalone",
      setupGate: new SetupGate(),
    });
    const session = await setupSession(app);
    const payload = {
      name: "Lab",
      host: info.host,
      port: info.port,
      username: fake.username,
      password: fake.password,
      tls: { fingerprintSha256: info.fingerprint },
      primary: true,
    };

    const tested = await app.request("/api/v1/connections/test", {
      method: "POST",
      headers: session.headers,
      body: JSON.stringify(payload),
    });
    expect(tested.status).toBe(200);
    const testBody = (await tested.json()) as {
      ok: boolean;
      designId?: string;
      deviceCount: number;
    };
    expect(testBody.ok).toBe(true);
    expect(testBody.designId).toBe("4");
    expect(testBody.deviceCount).toBeGreaterThan(0);
    expect((await stores.config.load()).connections).toEqual([]);

    const saved = await app.request("/api/v1/connections", {
      method: "PUT",
      headers: session.headers,
      body: JSON.stringify(payload),
    });
    expect(saved.status).toBe(200);
    const savedBody = (await saved.json()) as { id: string };
    const listed = await app.request("/api/v1/connections", { headers: session.headers });
    expect(((await listed.json()) as Array<{ id: string }>).map((item) => item.id)).toEqual([
      savedBody.id,
    ]);
    expect(bridge.primary()?.config.id).toBe(savedBody.id);

    const missing = await app.request("/api/v1/connections/does-not-exist", {
      method: "DELETE",
      headers: session.headers,
    });
    expect(missing.status).toBe(404);

    const deleted = await app.request(`/api/v1/connections/${savedBody.id}`, {
      method: "DELETE",
      headers: session.headers,
    });
    expect(deleted.status).toBe(200);
    expect((await stores.config.load()).connections).toEqual([]);
    expect((await stores.secrets.load()).passwords[savedBody.id]).toBeUndefined();
    expect(bridge.primary()).toBeUndefined();
  });
});
