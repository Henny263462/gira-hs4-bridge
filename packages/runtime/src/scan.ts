import { ConnectionError, DiscoveryError } from "@gira-hs/model";
import type { KoValue } from "@gira-hs/model";
import type { QcClient, QcDecoded } from "@gira-hs/protocol";
import type { RuntimeEvent } from "./types.ts";

export const SCAN_TIMEOUT_MS = 20_000;

interface ScanWaiter {
  resolve: () => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class ScanTracker {
  readonly values = new Map<string, KoValue>();
  private pending = new Map<string, KoValue>();
  private generation: number | undefined;
  private waiter: ScanWaiter | undefined;

  reset(): void {
    this.values.clear();
    this.pending.clear();
  }

  async run(client: QcClient, generation: number, timeoutMs: number): Promise<boolean> {
    this.generation = generation;
    this.pending = new Map();
    try {
      await new Promise<void>((resolve, reject) => {
        this.waiter = {
          resolve,
          reject,
          timer: setTimeout(() => {
            reject(new DiscoveryError("Timed out waiting for type 95", { retryable: true }));
          }, timeoutMs),
        };
        client.requestScan();
      });
    } catch (error) {
      if (this.generation === generation) {
        this.generation = undefined;
        this.pending.clear();
      }
      throw error;
    } finally {
      if (this.waiter) {
        clearTimeout(this.waiter.timer);
        this.waiter = undefined;
      }
    }
    if (this.generation !== generation) {
      return false;
    }
    this.values.clear();
    for (const [ko, value] of this.pending) {
      this.values.set(ko, value);
    }
    this.pending.clear();
    this.generation = undefined;
    return true;
  }

  handle(message: QcDecoded): RuntimeEvent | undefined {
    if (message.type === 2 && "ko" in message) {
      if (this.generation === undefined) {
        return undefined;
      }
      this.pending.set(message.ko, message.value);
      return {
        type: "state",
        ko: message.ko,
        value: message.value,
        source: "scan",
        generation: this.generation,
      };
    }
    if (message.type === 1 && "ko" in message) {
      this.values.set(message.ko, message.value);
      return { type: "state", ko: message.ko, value: message.value, source: "live" };
    }
    if (message.type === 95) {
      this.waiter?.resolve();
    }
    return undefined;
  }

  abort(reason: string): void {
    if (this.waiter) {
      clearTimeout(this.waiter.timer);
      this.waiter.reject(new ConnectionError(`Scan aborted (${reason})`));
      this.waiter = undefined;
    }
    this.generation = undefined;
  }
}
