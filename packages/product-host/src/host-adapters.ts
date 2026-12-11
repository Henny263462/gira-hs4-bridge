import type { Logger } from "@gira-hs/model";
import type { IntegrationAdapter } from "./integrations/registry.ts";

export async function startAdapters(
  adapters: Map<string, IntegrationAdapter>,
  logger: Logger,
): Promise<void> {
  for (const adapter of adapters.values()) {
    try {
      await adapter.start();
    } catch (error) {
      logger.warn("Integration start failed", {
        id: adapter.id,
        error: error instanceof Error ? error.message : "unknown",
      });
    }
  }
}

export async function stopAdapters(
  adapters: Map<string, IntegrationAdapter>,
  logger: Logger,
): Promise<void> {
  for (const adapter of [...adapters.values()].reverse()) {
    try {
      await adapter.stop();
    } catch (error) {
      logger.warn("Integration stop failed", {
        id: adapter.id,
        error: error instanceof Error ? error.message : "unknown",
      });
    }
  }
}

export async function restartAdapter(
  adapters: Map<string, IntegrationAdapter>,
  id: string,
): Promise<void> {
  const adapter = adapters.get(id);
  if (!adapter) {
    return;
  }
  await adapter.stop();
  await adapter.start();
}
