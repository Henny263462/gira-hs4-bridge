import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { createApiKey, hashApiKey, lookupApiKey, revokeApiKey } from "./persistence/api-keys.ts";
import { migrateStores } from "./persistence/migrate.ts";
import { FileStores } from "./persistence/stores.ts";

describe("api keys", () => {
  it("stores only hashes and looks up by token", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gira-keys-"));
    const stores = new FileStores(dir);
    const created = await createApiKey(stores, {
      name: "automation",
      scopes: ["devices:read", "devices:write"],
    });
    expect(created.token.startsWith("gira_")).toBe(true);
    const secrets = await stores.secrets.load();
    expect(JSON.stringify(secrets)).not.toContain(created.token);
    expect(secrets.apiKeyHashes[created.metadata.id]).toBe(hashApiKey(created.token));
    const found = await lookupApiKey(stores, created.token);
    expect(found).toEqual({
      id: created.metadata.id,
      scopes: ["devices:read", "devices:write"],
    });
    expect(await revokeApiKey(stores, created.metadata.id)).toBe(true);
    expect(await lookupApiKey(stores, created.token)).toBeUndefined();
  });
});

describe("persistence migrations", () => {
  it("migrates plaintext service tokens into hashed API keys", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gira-mig-"));
    const stores = new FileStores(dir);
    await stores.config.save({
      schemaVersion: 1,
      connections: [],
      bind: "127.0.0.1",
      port: 8787,
    });
    await stores.secrets.save({
      passwords: {},
      restTokens: {},
      serviceTokens: { legacy: "gira_plain_legacy_token_value" },
      apiKeyHashes: {},
    });
    const migrated = await migrateStores(stores);
    expect(migrated.schemaVersion).toBe(2);
    const secrets = await stores.secrets.load();
    expect(secrets.serviceTokens).toEqual({});
    expect(secrets.apiKeyHashes.legacy).toBe(hashApiKey("gira_plain_legacy_token_value"));
    expect((await stores.apiKeys.load()).keys[0]?.scopes).toEqual(["admin"]);
    expect(migrated.homekit?.username).toMatch(/^([0-9A-F]{2}:){5}[0-9A-F]{2}$/);
    await migrateStores(stores);
    expect((await stores.config.load()).schemaVersion).toBe(2);
  });
});
