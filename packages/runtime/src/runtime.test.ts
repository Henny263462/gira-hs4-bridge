import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vite-plus/test";
import { silentLogger } from "@gira-hs/model";
import { FakeHomeServer } from "@gira-hs/protocol";
import { GiraRuntime } from "./runtime.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../");
const projectXml = readFileSync(
  join(root, "fixtures/projects/synthetic/qc-client-project.xml"),
  "utf8",
);
const templatesXml = readFileSync(
  join(root, "fixtures/projects/synthetic/client-templates.xml"),
  "utf8",
);

describe("runtime fake HomeServer scenario", () => {
  const fake = new FakeHomeServer({
    projectXml,
    templatesXml,
    values: { "2242": { value: 1 }, "3001": { value: 0 }, "3002": { value: 50 } },
  });

  afterAll(async () => {
    await fake.stop();
  });

  it("connects, discovers, reaches ready, writes, reconnects", async () => {
    const info = await fake.start();
    const runtime = new GiraRuntime(
      {
        id: "lab",
        name: "Lab",
        host: info.host,
        port: info.port,
        username: fake.username,
        password: fake.password,
        tls: { fingerprintSha256: info.fingerprint },
      },
      { logger: silentLogger, autoReconnect: true },
    );

    const ready = new Promise<void>((resolve) => {
      runtime.subscribe((event) => {
        if (event.type === "ready") resolve();
      });
    });
    await runtime.connect();
    await ready;
    expect(runtime.status).toBe("ready");
    expect(runtime.devices.some((device) => device.id === "hs:device:101")).toBe(true);
    expect(runtime.getKoValue("2242")).toBe(1);

    const live = new Promise<void>((resolve) => {
      runtime.subscribe((event) => {
        if (event.type === "state" && event.source === "live" && event.ko === "2242") resolve();
      });
    });
    await runtime.setCapability("hs:device:101", "on:switch", 0);
    await live;

    fake.projectId = "synthetic-project-2";
    const reconnected = new Promise<void>((resolve) => {
      runtime.subscribe((event) => {
        if (event.type === "ready") resolve();
      });
    });
    fake.disconnectClients();
    await reconnected;
    expect(runtime.status).toBe("ready");
    expect(runtime.session?.projectId).toBe("synthetic-project-2");
    await runtime.disconnect();
  });

  it("rejects writes to unresolved or read-only capabilities", async () => {
    const info = fake.address;
    const runtime = new GiraRuntime(
      {
        id: "lab2",
        name: "Lab",
        host: info.host,
        port: info.port,
        username: fake.username,
        password: fake.password,
        tls: { fingerprintSha256: info.fingerprint },
      },
      { logger: silentLogger, autoReconnect: false },
    );
    await runtime.connect();
    const window = runtime.devices.find((device) => device.definitionId === "107");
    expect(window).toBeTruthy();
    await expect(runtime.setCapability("hs:device:107", "contact:win_status", 1)).rejects.toThrow(
      /not writable|Capability/,
    );
    await runtime.disconnect();
  });

  it("does not reconnect after a non-retryable TLS failure", async () => {
    const info = fake.address;
    const runtime = new GiraRuntime(
      {
        id: "untrusted",
        name: "Lab",
        host: info.host,
        port: info.port,
        username: fake.username,
        password: fake.password,
        tls: {},
      },
      { logger: silentLogger, autoReconnect: true },
    );
    await expect(runtime.connect()).rejects.toThrow(/certificate|TLS|fingerprint/i);
    expect(runtime.status).toBe("error");
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(runtime.status).toBe("error");
    await runtime.disconnect();
  });

  it("leaves scanning after a scan timeout", async () => {
    fake.holdScan = true;
    const info = fake.address;
    const runtime = new GiraRuntime(
      {
        id: "timeout",
        name: "Lab",
        host: info.host,
        port: info.port,
        username: fake.username,
        password: fake.password,
        tls: { fingerprintSha256: info.fingerprint },
      },
      { logger: silentLogger, autoReconnect: false, scanTimeoutMs: 200 },
    );
    await expect(runtime.connect()).rejects.toThrow(/Timed out waiting for type 95/);
    expect(runtime.status).toBe("error");
    fake.holdScan = false;
    await runtime.disconnect();
  });
});
