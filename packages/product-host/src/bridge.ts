import { EventEmitter } from "node:events";
import type { Logger } from "@gira-hs/model";
import type { ConnectionConfig } from "@gira-hs/model";
import { GiraRuntime } from "@gira-hs/runtime";
import type { RuntimeEvent } from "@gira-hs/runtime";

export class BridgeManager extends EventEmitter {
  private readonly runtimes = new Map<string, GiraRuntime>();
  primaryId: string | undefined;

  constructor(private readonly logger: Logger) {
    super();
  }

  list(): GiraRuntime[] {
    return [...this.runtimes.values()];
  }

  get(id: string): GiraRuntime | undefined {
    return this.runtimes.get(id);
  }

  primary(): GiraRuntime | undefined {
    if (this.primaryId) {
      return this.runtimes.get(this.primaryId);
    }
    return this.list()[0];
  }

  async upsert(config: ConnectionConfig, primary = false): Promise<GiraRuntime> {
    const existing = this.runtimes.get(config.id);
    if (existing) {
      await existing.disconnect();
      this.runtimes.delete(config.id);
    }
    const runtime = new GiraRuntime(config, {
      logger: this.logger.child({ connection: config.id }),
    });
    runtime.subscribe((event: RuntimeEvent) => this.emit("event", config.id, event));
    this.runtimes.set(config.id, runtime);
    if (primary || !this.primaryId) {
      this.primaryId = config.id;
    }
    await runtime.connect();
    return runtime;
  }

  async remove(id: string): Promise<void> {
    const existing = this.runtimes.get(id);
    if (existing) {
      await existing.disconnect();
      this.runtimes.delete(id);
    }
    if (this.primaryId === id) {
      this.primaryId = this.list()[0]?.config.id;
    }
  }

  async disconnectAll(): Promise<void> {
    await Promise.all([...this.runtimes.values()].map((runtime) => runtime.disconnect()));
    this.runtimes.clear();
    this.primaryId = undefined;
  }
}
