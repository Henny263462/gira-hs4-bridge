// Starts a simulated HomeServer and a Gira Bridge server for the Python tests.
// Bundled to dist/fixture-server.mjs so it also runs in a Linux container.
// Prints one JSON line {url, apiKey} and runs until stdin closes.
import { mkdtemp } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FakeHomeServer } from "@gira-hs/protocol";
import { createApiKey, GiraProductHost } from "@gira-hs/product-host";
import { silentLogger } from "@gira-hs/model";
import type { ApiKeyScope } from "@gira-hs/api-contract";

const fixturesDir =
  process.env.GIRA_FIXTURES_DIR ??
  join(dirname(fileURLToPath(import.meta.url)), "../../../fixtures/projects/synthetic");
const fixture = (name: string) => readFileSync(join(fixturesDir, name), "utf8");
const fake = new FakeHomeServer({
  projectXml: fixture("qc-client-project.xml"),
  templatesXml: fixture("client-templates.xml"),
  values: { 2242: { value: 1 }, 3002: { value: 40 } },
});
const info = await fake.start();
const host = new GiraProductHost({
  dataDir: await mkdtemp(join(tmpdir(), "gira-ha-fixture-")),
  // GIRA_FIXTURE_BIND=0.0.0.0 lets containers reach it (ioBroker smoke test).
  bind: process.env.GIRA_FIXTURE_BIND ?? "127.0.0.1",
  port: Number(process.env.GIRA_FIXTURE_PORT ?? 0),
  logger: silentLogger,
});
const { port } = await host.start();
await host.migrateLegacyConnection({
  host: info.host,
  port: info.port,
  username: fake.username,
  password: fake.password,
  tls: { fingerprint: info.fingerprint },
});
await host.restoreConnections();
await host.stores.auth.save({
  users: [
    { id: "u", username: "admin", passwordHash: "x", role: "admin", createdAt: "", updatedAt: "" },
  ],
});
const scopes: ApiKeyScope[] = process.argv.includes("--read-only")
  ? ["devices:read", "rooms:read"]
  : ["devices:read", "devices:write", "rooms:read"];
const { token } = await createApiKey(host.stores, { name: "home-assistant", scopes });
process.stdout.write(`${JSON.stringify({ url: `http://127.0.0.1:${port}`, apiKey: token })}\n`);

const stop = async () => {
  await host.stop();
  await fake.stop();
  process.exit(0);
};
process.stdin.on("end", stop);
process.stdin.on("close", stop);
process.stdin.resume();
