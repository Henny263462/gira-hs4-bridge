import { mkdtemp } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vite-plus/test";
import { FakeHomeServer } from "@gira-hs/protocol";
import { createApiKey, GiraProductHost } from "@gira-hs/product-host";
import { silentLogger } from "@gira-hs/model";
import {
  GiraHomeServerPlatform,
  mapDevice,
  plugin as registerPlugin,
  resolveInstanceConfig,
} from "./platform.ts";
import { createHomebridgeHarness } from "./harness.ts";
import type { Device } from "@gira-hs/model";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../");

function device(partial: Partial<Device> & Pick<Device, "semanticType" | "capabilities">): Device {
  return {
    id: "hs:device:1",
    definitionId: "1",
    templateId: "1-101_1",
    templateFamily: "1-101",
    name: "Lab",
    datapointIds: [],
    ...partial,
  };
}

describe("homebridge mapping", () => {
  it("maps lights to Lightbulb and dimmers with brightness", () => {
    expect(
      mapDevice(
        device({
          semanticType: "light",
          capabilities: [
            {
              id: "on:switch",
              kind: "on",
              slot: "switch",
              ko: "2242",
              operations: ["toggle"],
              writable: true,
            },
          ],
        }),
      )?.service,
    ).toBe("Lightbulb");

    expect(
      mapDevice(
        device({
          semanticType: "dimmer",
          capabilities: [
            {
              id: "on:s",
              kind: "on",
              slot: "dim_s",
              ko: "3001",
              operations: ["toggle"],
              writable: true,
            },
            {
              id: "brightness:v",
              kind: "brightness",
              slot: "dim_val",
              ko: "3002",
              operations: ["set"],
              writable: true,
            },
          ],
        }),
      )?.characteristics.map((item) => item.characteristic),
    ).toEqual(["On", "Brightness"]);
  });

  it("maps WindowCovering with current/target/position state and optional tilt", () => {
    const covering = mapDevice(
      device({
        semanticType: "blind",
        capabilities: [
          {
            id: "pos",
            kind: "position",
            slot: "jal_lz",
            ko: "4001",
            operations: ["set"],
            writable: true,
          },
          {
            id: "tilt",
            kind: "tilt",
            slot: "jal_kz",
            ko: "4002",
            operations: ["set"],
            writable: true,
          },
        ],
      }),
    );
    expect(covering?.service).toBe("WindowCovering");
    expect(covering?.characteristics.map((item) => item.characteristic)).toEqual([
      "CurrentPosition",
      "TargetPosition",
      "PositionState",
      "CurrentHorizontalTiltAngle",
      "TargetHorizontalTiltAngle",
    ]);
  });

  it("does not map unresolved capabilities", () => {
    expect(
      mapDevice(
        device({
          semanticType: "light",
          capabilities: [
            { id: "on:switch", kind: "on", slot: "switch", operations: ["toggle"], writable: true },
          ],
        }),
      ),
    ).toBeUndefined();
  });
});

describe("homebridge platform harness", () => {
  const fake = new FakeHomeServer({
    projectXml: readFileSync(
      join(root, "fixtures/projects/synthetic/qc-client-project.xml"),
      "utf8",
    ),
    templatesXml: readFileSync(
      join(root, "fixtures/projects/synthetic/client-templates.xml"),
      "utf8",
    ),
    values: { "2242": { value: 1 }, "4001": { value: 50 } },
  });

  afterAll(async () => {
    await fake.stop();
  });

  it("loads the plugin, starts the embedded host, and syncs accessories", async () => {
    const info = await fake.start();
    const dir = await mkdtemp(join(tmpdir(), "gira-hb-"));
    const harness = createHomebridgeHarness();
    registerPlugin(harness.api);
    const platform = new GiraHomeServerPlatform(
      harness.log,
      {
        platform: "GiraHomeServer",
        name: "Gira HomeServer",
        host: info.host,
        port: info.port,
        username: fake.username,
        password: fake.password,
        tls: { fingerprint: info.fingerprint },
        dataDir: dir,
        management: { enabled: true, bind: "127.0.0.1", port: 0 },
      },
      harness.api,
    );
    const cached = new harness.api.platformAccessory(
      "Old",
      harness.hap.uuid.generate("hs:device:gone"),
    );
    cached.context.deviceId = "hs:device:gone";
    platform.configureAccessory(cached as never);
    harness.launch();
    const deadline = Date.now() + 8_000;
    while (
      Date.now() < deadline &&
      (!harness.registered.some(
        (item) => item.displayName === "Dimmer" && item.getService(harness.hap.Service.Lightbulb),
      ) ||
        !harness.registered.some((item) => item.displayName === "Blind"))
    ) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect(harness.registered.length).toBeGreaterThan(0);
    expect(harness.registered.some((item) => item.displayName === "Light")).toBe(true);
    expect(harness.registered.some((item) => item.displayName === "Dimmer")).toBe(true);
    expect(harness.registered.some((item) => item.displayName === "Blind")).toBe(true);
    expect(harness.registered.some((item) => item.displayName === "Hidden")).toBe(false);
    expect(harness.unregistered.length).toBeGreaterThan(0);

    const dimmer = harness.registered.find((item) => item.displayName === "Dimmer");
    expect(dimmer?.services.map((service) => service.type)).toContain("Lightbulb");
    const on = dimmer
      ?.getService(harness.hap.Service.Lightbulb)
      ?.getCharacteristic(harness.hap.Characteristic.On);
    console.log(
      JSON.stringify(
        harness.registered.map((a) => [
          a.displayName,
          a.context,
          a.services.map((s) => String(s.type)),
        ]),
      ),
    );
    expect(on).toBeDefined();
    await on?.write(true);

    const covering = harness.registered.find((item) => item.displayName === "Blind");
    expect(covering?.getService(harness.hap.Service.WindowCovering)).toBeDefined();

    const port = platform.productHost?.port;
    expect(port).toBeGreaterThan(0);
    const status = await fetch(`http://127.0.0.1:${port}/api/v1/auth/status`);
    expect(status.status).toBe(200);
    const body = (await status.json()) as { hostMode: string; setupRequired: boolean };
    expect(body.hostMode).toBe("homebridge");
    expect(body.setupRequired).toBe(true);

    harness.shutdown();
    await new Promise((resolve) => setTimeout(resolve, 50));
  });

  it("client mode hosts the web UI and mirrors devices from a bridge server", async () => {
    const serverFake = new FakeHomeServer({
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
    const info = await serverFake.start();
    const server = new GiraProductHost({
      dataDir: await mkdtemp(join(tmpdir(), "gira-hb-server-")),
      bind: "127.0.0.1",
      port: 0,
      distribution: "standalone",
      logger: silentLogger,
    });
    const { port: serverPort } = await server.start();
    const origin = `http://127.0.0.1:${serverPort}`;
    await server.migrateLegacyConnection({
      host: info.host,
      port: info.port,
      username: serverFake.username,
      password: serverFake.password,
      tls: { fingerprint: info.fingerprint },
    });
    await server.restoreConnections();
    await server.stores.auth.save({
      users: [
        {
          id: "u1",
          username: "admin",
          passwordHash: "x",
          role: "admin",
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
    });
    const { token } = await createApiKey(server.stores, { name: "homebridge", scopes: ["admin"] });

    const harness = createHomebridgeHarness();
    const platform = new GiraHomeServerPlatform(
      harness.log,
      {
        platform: "GiraHomeServer",
        mode: "client",
        client: { url: origin, apiKey: token },
        dataDir: await mkdtemp(join(tmpdir(), "gira-hb-client-")),
        management: { bind: "127.0.0.1", port: 0 },
      },
      harness.api,
    );
    harness.launch();
    const deadline = Date.now() + 8_000;
    while (
      Date.now() < deadline &&
      !harness.registered.some((item) => item.displayName === "Dimmer")
    ) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect(platform.mode).toBe("client");
    expect(harness.registered.some((item) => item.displayName === "Dimmer")).toBe(true);

    const on = harness.registered
      .find((item) => item.displayName === "Dimmer")
      ?.getService(harness.hap.Service.Lightbulb)
      ?.getCharacteristic(harness.hap.Characteristic.On);
    expect(on).toBeDefined();
    await on?.write(false);
    const history = server.activity.query({ deviceId: "hs:device:102" });
    expect(history.items.some((item) => item.kind === "command")).toBe(true);

    const clientPort = platform.productHost?.port;
    const status = (await (
      await fetch(`http://127.0.0.1:${clientPort}/api/v1/auth/status`)
    ).json()) as { distribution: string; instanceMode: string };
    expect(status).toMatchObject({ distribution: "homebridge", instanceMode: "client" });

    harness.shutdown();
    await new Promise((resolve) => setTimeout(resolve, 50));
    await server.stop();
    await serverFake.stop();
  });

  it("maps the legacy external connectionMode to client mode", () => {
    expect(
      resolveInstanceConfig({
        platform: "GiraHomeServer",
        connectionMode: "external",
        external: { url: "http://bridge:8787", apiKey: "gira_k" },
      }),
    ).toEqual({ mode: "client", remote: { url: "http://bridge:8787", apiKey: "gira_k" } });
    expect(resolveInstanceConfig({ platform: "GiraHomeServer" }).mode).toBe("server");
  });
});
