import { mkdtemp, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterAll, describe, expect, it } from "vite-plus/test";
import { FakeHomeServer } from "@gira-hs/protocol";
import { createApp } from "./app.ts";
import { BridgeManager } from "./bridge.ts";
import { FileStores } from "./stores.ts";
import { createLogger, silentLogger } from "@gira-hs/model";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../");
const mkdtempAsync = promisify(mkdtemp);

describe("server API", () => {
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

  it("serves status, devices, writes, and websocket-shaped events", async () => {
    const info = await fake.start();
    const dir = await mkdtempAsync(join(tmpdir(), "gira-hs-"));
    const stores = new FileStores(dir);
    const bridge = new BridgeManager(silentLogger);
    await bridge.upsert(
      {
        id: "lab",
        name: "Lab",
        host: info.host,
        port: info.port,
        username: fake.username,
        password: fake.password,
        tls: { fingerprintSha256: info.fingerprint },
      },
      true,
    );
    const app = createApp({ bridge, stores, bind: "127.0.0.1" });

    const status = await app.request("/api/v1/status");
    expect(status.status).toBe(200);
    const statusBody = (await status.json()) as { status: string };
    expect(statusBody.status).toBe("ready");

    const devices = await app.request("/api/v1/devices");
    const list = (await devices.json()) as Array<{ id: string }>;
    expect(Array.isArray(list)).toBe(true);
    expect(list.some((item) => item.id === "hs:device:101")).toBe(true);

    const write = await app.request("/api/v1/devices/hs:device:101/capabilities/on:switch", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value: 0 }),
    });
    expect(write.status).toBe(200);

    const diag = await app.request("/api/v1/diagnostics");
    const diagnostics = (await diag.json()) as { projectId?: string };
    expect(diagnostics.projectId).toBe("synthetic-project-1");
    expect(JSON.stringify(diagnostics)).not.toContain("lab-pass");
    expect(JSON.stringify(diagnostics)).not.toContain("synthetic-session-key");

    await bridge.disconnectAll();
    void createLogger;
  });
});
