import {
  EmbeddedBridgeSource,
  RemoteBridgeSource,
  type BridgeDevice,
  type BridgeDeviceState,
  type BridgeEventListener,
  type BridgeRoom,
  type BridgeSource,
} from "@gira-hs/integration-sdk";
import type { GiraProductHost } from "./host.ts";
import type { RemoteTarget } from "./instance.ts";

/**
 * Device access for a platform integration (HomeKit, ioBroker, …) that works
 * the same in both instance modes:
 * - server: reads the local runtime,
 * - client: talks to the bridge server and follows changes of its address.
 *
 * Listeners survive a server switch; a "ready" event is emitted after each
 * switch so integrations re-sync their objects.
 */
export class PlatformBridgeSource implements BridgeSource {
  private inner: BridgeSource | undefined;
  private innerOff: (() => void) | undefined;
  private offChange: (() => void) | undefined;
  private readonly listeners = new Set<BridgeEventListener>();
  private started = false;

  constructor(
    private readonly host: GiraProductHost,
    private readonly origin: string,
  ) {}

  /** Call after host.start() so client mode knows its server. */
  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    if (this.host.instance.mode === "server") {
      this.use(
        new EmbeddedBridgeSource({
          origin: this.origin,
          getRuntime: () => this.host.primary(),
          subscribe: (listener) =>
            this.host.subscribe((_id, event) => listener(event as Parameters<typeof listener>[0])),
        }),
      );
      await this.inner?.start();
      return;
    }
    await this.switchTo(this.host.instance.target());
    this.offChange = this.host.instance.onChange((target) => void this.switchTo(target));
  }

  async stop(): Promise<void> {
    this.started = false;
    this.offChange?.();
    this.offChange = undefined;
    this.innerOff?.();
    await this.inner?.stop();
    this.inner = undefined;
  }

  get connected(): boolean {
    return Boolean(this.inner);
  }

  private use(source: BridgeSource): void {
    this.innerOff?.();
    this.inner = source;
    this.innerOff = source.subscribe((event) => this.emit(event));
  }

  private async switchTo(target: RemoteTarget | undefined): Promise<void> {
    this.innerOff?.();
    this.innerOff = undefined;
    await this.inner?.stop();
    this.inner = undefined;
    if (!target) {
      this.emit({ type: "status", status: "disconnected" });
      return;
    }
    const source = new RemoteBridgeSource({ baseUrl: target.url, apiKey: target.apiKey });
    this.use(source);
    await source.start();
    this.emit({ type: "ready" });
  }

  private require(): BridgeSource {
    if (!this.inner) throw new Error("No bridge server configured");
    return this.inner;
  }

  async getDevices(): Promise<BridgeDevice[]> {
    return this.inner ? this.inner.getDevices() : [];
  }

  async getDevice(id: string): Promise<BridgeDevice | undefined> {
    return this.inner?.getDevice(id);
  }

  async getRooms(): Promise<BridgeRoom[]> {
    return this.inner ? this.inner.getRooms() : [];
  }

  async getState(deviceId: string): Promise<BridgeDeviceState> {
    return this.require().getState(deviceId);
  }

  async setCapability(deviceId: string, capabilityId: string, value: unknown): Promise<void> {
    await this.require().setCapability(deviceId, capabilityId, value);
  }

  subscribe(listener: BridgeEventListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: Parameters<BridgeEventListener>[0]): void {
    for (const listener of this.listeners) listener(event);
  }
}
