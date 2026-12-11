import type { Logger } from "@gira-hs/model";
import type { BridgeManager } from "./bridge.ts";
import { migrateStores } from "./persistence/migrate.ts";
import type { FileStores } from "./persistence/stores.ts";

export interface LegacyConnectionInput {
  name?: string;
  host?: string;
  port?: number;
  username?: string;
  password?: string;
  tls?: { fingerprint?: string; fingerprintSha256?: string };
  designId?: string;
}

export async function restorePrimaryConnection(
  stores: FileStores,
  bridge: BridgeManager,
  logger: Logger,
): Promise<void> {
  const config = await stores.config.load();
  const primary =
    config.connections.find((item) => item.id === config.primaryId) ?? config.connections[0];
  if (!primary) {
    return;
  }
  try {
    await bridge.upsert(await stores.toRuntimeConfig(primary), true);
  } catch (error) {
    logger.warn("Initial HomeServer connect failed", {
      error: error instanceof Error ? error.message : "unknown",
    });
  }
}

export async function migrateLegacyConnection(
  stores: FileStores,
  logger: Logger,
  input: LegacyConnectionInput,
): Promise<void> {
  if (!input.host || !input.username || !input.password) {
    return;
  }
  await migrateStores(stores);
  const config = await stores.config.load();
  if (config.connections.length > 0) {
    return;
  }
  const id = "migrated-homebridge";
  logger.info("Migrating legacy Homebridge connection into the shared store", {
    host: input.host,
    username: input.username,
  });
  const secrets = await stores.secrets.load();
  await stores.secrets.save({
    ...secrets,
    passwords: { ...secrets.passwords, [id]: input.password },
  });
  await stores.config.save({
    ...config,
    connections: [
      {
        id,
        name: input.name ?? "Gira HomeServer",
        host: input.host,
        port: input.port ?? 443,
        username: input.username,
        tls: {
          fingerprintSha256: input.tls?.fingerprintSha256 ?? input.tls?.fingerprint,
        },
        designId: input.designId,
        primary: true,
      },
    ],
    primaryId: id,
  });
}
