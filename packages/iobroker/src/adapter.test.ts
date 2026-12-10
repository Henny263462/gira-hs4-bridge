import { mkdtemp } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vite-plus/test";
import { silentLogger } from "@gira-hs/model";
import { createApiKey, GiraProductHost } from "@gira-hs/product-host";
import { FakeHomeServer } from "@gira-hs/protocol";
import { GiraIoBrokerAdapter, safeId, type IoBrokerApi } from "./adapter.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../");

/** In-memory stand-in for the ioBroker adapter API. */
class FakeIoBroker implements IoBrokerApi {
  readonly namespace = "gira-hs.0";
  readonly objects = new Map<string, Record<string, unknown>>();
  readonly states = new Map<string, { val: unknown; ack: boolean }>();
  readonly subscriptions: string[] = [];
  readonly messages: string[] = [];
  readonly log = {
    debug: () => undefined,
    info: (message: string) => this.messages.push(message),
    warn: (message: string) => this.messages.push(`warn: ${message}`),
    error: (message: string) => this.messages.push(`error: ${message}`),
  };
  async extendObjectAsync(id: string, object: Record<string, unknown>) {
    this.objects.set(`${this.namespace}.${id}`, {
      ...this.objects.get(`${this.namespace}.${id}`),
      ...object,
    });
  }
  async setStateAsync(id: string, state: { val: unknown; ack: boolean }) {
    this.states.set(id, state);
  }
  subscribeStates(pattern: string) {
    this.subscriptions.push(pattern);
  }
  async getAdapterObjectsAsync() {
    return Object.fromEntries(this.objects);
  }
  async delObjectAsync(id: string) {
    for (const key of this.objects.keys()) {
      if (key === `${this.namespace}.${id}` || key.startsWith(`${this.namespace}.${id}.`)) {
        this.objects.delete(key);
      }
    }
  }
}

function fakeHomeServer() {
  return new FakeHomeServer({
    projectXml: readFileSync(
      join(root, "fixtures/projects/synthetic/qc-client-project.xml"),
      "utf8",
    ),
    templatesXml: readFileSync(
      join(root, "fixtures/projects/synthetic/client-templates.xml"),
      "utf8",
    ),
    values: { "2242": { value: 1 }, "3002": { value: 40 } },
  });
}

async function waitFor(check: () => boolean, timeoutMs = 8000): Promise<void> {
  const until = Date.now() + timeoutMs;
  while (!check()) {
    if (Date.now() > until) throw new Error("Timed out");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function connectServerHost(host: GiraProductHost, fake: FakeHomeServer) {
  const info = await fake.start();
  await host.migrateLegacyConnection({
    host: info.host,
    port: info.port,
    username: fake.username,
    password: fake.password,
    tls: { fingerprint: info.fingerprint },
  });
  await host.restoreConnections();
}

describe("ioBroker adapter", () => {
  const cleanups: Array<() => Promise<unknown>> = [];
  afterAll(async () => {
    for (const cleanup of cleanups.reverse()) await cleanup();
  });

  it("makes ioBroker-safe ids", () => {
    expect(safeId("hs:device:101")).toBe("hs_device_101");
  });

  it("server mode: mirrors devices as states and writes back", async () => {
    const fake = fakeHomeServer();
    const io = new FakeIoBroker();
    const dataDir = await mkdtemp(join(tmpdir(), "gira-iob-"));
    const adapter = new GiraIoBrokerAdapter(io, {
      config: { mode: "server", webPort: 0, bind: "127.0.0.1" },
      dataDir,
      logger: silentLogger,
    });
    // Connection data is normally entered in the web UI; store it up front here.
    const seed = new GiraProductHost({ dataDir, logger: silentLogger, managementEnabled: false });
    await connectServerHost(seed, fake);
    await seed.stop();
    cleanups.push(() => fake.stop());

    await adapter.start();
    cleanups.push(() => adapter.stop());
    await waitFor(() => io.objects.has("gira-hs.0.devices.hs_device_102.brightness"));

    expect(io.objects.get("gira-hs.0.devices.hs_device_102")).toMatchObject({
      type: "device",
      common: { name: "Dimmer" },
    });
    expect(io.objects.get("gira-hs.0.devices.hs_device_102.brightness")).toMatchObject({
      common: { role: "level.dimmer", type: "number", unit: "%", write: true },
    });
    expect(io.objects.get("gira-hs.0.devices.hs_device_101.on")).toMatchObject({
      common: { type: "boolean", write: true },
    });
    expect(io.states.get("info.mode")?.val).toBe("server");
    expect(String(io.states.get("info.webUrl")?.val)).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    await waitFor(() => io.states.get("info.connection")?.val === true);
    expect(io.subscriptions).toContain("devices.*");

    // ioBroker user write → HomeServer → live event → ack'ed state.
    await adapter.onStateChange("gira-hs.0.devices.hs_device_101.on", { val: false, ack: false });
    const history = adapter.productHost!.activity.query({ deviceId: "hs:device:101" });
    expect(
      history.items.some((item) => item.kind === "command" && item.origin === "iobroker"),
    ).toBe(true);
    await waitFor(() => io.states.get("devices.hs_device_101.on")?.val === false);
    expect(io.states.get("devices.hs_device_101.on")?.ack).toBe(true);

    // Hiding a device in the bridge removes its objects on the next sync.
    adapter.productHost!.bridge.setExcluded(["hs:device:102"]);
    await adapter.sync();
    expect(io.objects.has("gira-hs.0.devices.hs_device_102")).toBe(false);
    expect(io.objects.has("gira-hs.0.devices.hs_device_102.brightness")).toBe(false);
  }, 30_000);

  it("client mode: uses another bridge as server and still hosts the web UI", async () => {
    const fake = fakeHomeServer();
    const server = new GiraProductHost({
      dataDir: await mkdtemp(join(tmpdir(), "gira-iob-server-")),
      bind: "127.0.0.1",
      port: 0,
      logger: silentLogger,
    });
    const { port } = await server.start();
    await connectServerHost(server, fake);
    cleanups.push(() => fake.stop());
    cleanups.push(() => server.stop());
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
    const { token } = await createApiKey(server.stores, { name: "iobroker", scopes: ["admin"] });

    const io = new FakeIoBroker();
    const adapter = new GiraIoBrokerAdapter(io, {
      config: {
        mode: "client",
        webPort: 0,
        bind: "127.0.0.1",
        serverUrl: `http://127.0.0.1:${port}`,
        serverApiKey: token,
      },
      dataDir: await mkdtemp(join(tmpdir(), "gira-iob-client-")),
      logger: silentLogger,
    });
    await adapter.start();
    cleanups.push(() => adapter.stop());
    await waitFor(() => io.objects.has("gira-hs.0.devices.hs_device_102.brightness"));
    expect(io.states.get("info.mode")?.val).toBe("client");

    await adapter.onStateChange("gira-hs.0.devices.hs_device_102.brightness", {
      val: 70,
      ack: false,
    });
    const history = server.activity.query({ deviceId: "hs:device:102" });
    expect(history.items.some((item) => item.kind === "command" && item.value === 70)).toBe(true);
    await waitFor(() => io.states.get("devices.hs_device_102.brightness")?.val === 70);

    const ui = await fetch(`${String(io.states.get("info.webUrl")?.val)}/api/v1/auth/status`);
    expect(await ui.json()).toMatchObject({ distribution: "iobroker", instanceMode: "client" });
  }, 30_000);
});
