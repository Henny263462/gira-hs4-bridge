import { CURRENT_SCHEMA_VERSION, type FileStores, type PublicConfig } from "./stores.ts";
import { hashApiKey, tokenPrefix } from "./api-keys.ts";

export async function migrateStores(stores: FileStores): Promise<PublicConfig> {
  const config = await stores.config.load();
  let version = config.schemaVersion ?? 1;
  let next = config;
  if (version < 2) {
    next = await migrateToV2(stores, next);
    version = 2;
  }
  if (next.schemaVersion !== CURRENT_SCHEMA_VERSION) {
    next = { ...next, schemaVersion: CURRENT_SCHEMA_VERSION };
    await stores.config.save(next);
  }
  return next;
}

async function migrateToV2(stores: FileStores, config: PublicConfig): Promise<PublicConfig> {
  const secrets = await stores.secrets.load();
  const file = await stores.apiKeys.load();
  const keys = [...file.keys];
  for (const [id, token] of Object.entries(secrets.serviceTokens)) {
    if (!token || keys.some((item) => item.id === id)) {
      continue;
    }
    secrets.apiKeyHashes[id] = hashApiKey(token);
    keys.push({
      id,
      name: id,
      scopes: ["admin"],
      createdAt: new Date().toISOString(),
      prefix: tokenPrefix(token),
    });
  }
  secrets.serviceTokens = {};
  if (!secrets.homekit?.pin) {
    secrets.homekit = {
      pin: secrets.homekit?.pin ?? generateHomeKitPin(),
      setupUri: secrets.homekit?.setupUri,
    };
  }
  await stores.secrets.save(secrets);
  await stores.apiKeys.save({ keys });
  const migrated: PublicConfig = {
    ...config,
    schemaVersion: 2,
    homekit: config.homekit ?? {
      enabled: true,
      bridgeName: "Gira HomeServer",
      port: 51826,
      advertiser: "ciao",
      username: generateBridgeUsername(),
    },
    mcp: config.mcp ?? { enabled: true },
  };
  await stores.config.save(migrated);
  return migrated;
}

export function generateHomeKitPin(): string {
  const digits = Array.from({ length: 8 }, () => Math.floor(Math.random() * 10));
  return `${digits.slice(0, 3).join("")}-${digits.slice(3, 5).join("")}-${digits.slice(5).join("")}`;
}

export function generateBridgeUsername(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  bytes[0] = (bytes[0]! & 0xfe) | 0x02;
  return [...bytes]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join(":")
    .toUpperCase();
}
