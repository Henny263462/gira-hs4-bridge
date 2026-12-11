import type { Logger } from "@gira-hs/model";
import type { SetupGate } from "./app.ts";
import type { FileStores } from "./persistence/stores.ts";

export async function announceSetupCode(
  stores: FileStores,
  setupGate: SetupGate,
  logger: Logger,
): Promise<void> {
  const users = await stores.auth.list().catch(() => []);
  if (users.length > 0) return;
  logger.warn(
    `Setup code: ${setupGate.code} — enter it when creating the first admin from another device`,
    { setupCode: setupGate.code },
  );
}
