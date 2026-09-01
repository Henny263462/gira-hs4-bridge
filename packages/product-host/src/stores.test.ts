import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { FileStores } from "./persistence/stores.ts";

describe("secret and session redaction stores", () => {
  it("keeps secrets out of the public config file", async () => {
    const dir = await mkdtemp(join(tmpdir(), "gira-store-"));
    const stores = new FileStores(dir);
    await stores.config.save({
      schemaVersion: 2,
      connections: [
        {
          id: "lab",
          name: "Lab",
          host: "127.0.0.1",
          port: 443,
          username: "qc",
          tls: {},
        },
      ],
      bind: "127.0.0.1",
      port: 8787,
    });
    await stores.secrets.save({
      passwords: { lab: "secret-password" },
      restTokens: { lab: "rest-token-value" },
      serviceTokens: {},
      apiKeyHashes: {},
    });
    const config = JSON.stringify(await stores.config.load());
    expect(config).not.toContain("secret-password");
    expect(config).not.toContain("rest-token-value");
    const secrets = await stores.secrets.load();
    expect(secrets.passwords.lab).toBe("secret-password");
  });
});
