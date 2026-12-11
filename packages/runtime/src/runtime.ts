import { EventEmitter } from "node:events";
import { ConnectionError, createLogger, isGiraError } from "@gira-hs/model";
import type {
  ConnectionConfig,
  ConnectionStatus,
  Device,
  Diagnostics,
  KoValue,
  Logger,
  Project,
  QcSession,
  Room,
} from "@gira-hs/model";
import { buildProject, downloadDiscoveryFiles, maybeMergeRest } from "@gira-hs/discovery";
import { QcClient } from "@gira-hs/protocol";
import type { QcDecoded } from "@gira-hs/protocol";
import { encodeCapabilityValue, resolveWritableCapability } from "./capability.ts";
import { buildDiagnostics } from "./diagnostics.ts";
import { SCAN_TIMEOUT_MS, ScanTracker } from "./scan.ts";
import { MAX_BACKOFF_MS, MIN_BACKOFF_MS, waitForSession } from "./session.ts";
import type { RuntimeEvent, RuntimeOptions } from "./types.ts";

export { encodeCapabilityValue };
export type { RuntimeEvent, RuntimeOptions };

export class GiraRuntime extends EventEmitter {
  status: ConnectionStatus = "disconnected";
  project: Project | undefined;
  session: QcSession | undefined;
  lastScanAt: string | undefined;
  lastReconnectAt: string | undefined;
  lastError: string | undefined;
  restAvailable = false;
  restToken: string | undefined;
  homeserverVersion: string | undefined;
  scanGeneration = 0;
  private readonly scan = new ScanTracker();
  private excluded = new Set<string>();
  private client: QcClient | undefined;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private backoff = MIN_BACKOFF_MS;
  private closed = false;
  private opening = false;
  private lastFailureRetryable = true;
  private readonly logger: Logger;
  private readonly autoReconnect: boolean;
  private readonly scanTimeoutMs: number;

  constructor(
    readonly config: ConnectionConfig,
    options: RuntimeOptions = {},
  ) {
    super();
    this.logger = options.logger ?? createLogger({ name: `runtime:${config.id}` });
    this.autoReconnect = options.autoReconnect ?? true;
    this.scanTimeoutMs = options.scanTimeoutMs ?? SCAN_TIMEOUT_MS;
  }

  get rooms(): Room[] {
    return this.project?.rooms ?? [];
  }

  get devices(): Device[] {
    const all = this.project?.devices ?? [];
    return this.excluded.size ? all.filter((device) => !this.excluded.has(device.id)) : all;
  }

  get allDevices(): Device[] {
    return this.project?.devices ?? [];
  }

  setExcluded(ids: Iterable<string>): void {
    this.excluded = new Set(ids);
  }

  isExcluded(deviceId: string): boolean {
    return this.excluded.has(deviceId);
  }

  get deviceDefinitions(): Device[] {
    return this.project?.deviceDefinitions ?? [];
  }

  async connect(): Promise<void> {
    this.closed = false;
    await this.openSession(false);
  }

  async disconnect(): Promise<void> {
    this.closed = true;
    this.clearReconnectTimer();
    this.teardownClient("disconnect");
    this.setStatus("disconnected");
  }

  subscribe(listener: (event: RuntimeEvent) => void): () => void {
    this.on("runtime", listener);
    return () => this.off("runtime", listener);
  }

  getState(deviceId: string): Record<string, KoValue> {
    const device = this.devices.find((item) => item.id === deviceId);
    if (!device) {
      return {};
    }
    const out: Record<string, KoValue> = {};
    for (const id of device.datapointIds) {
      const ko = id.replace(/^hs:ko:/, "");
      const value = this.scan.values.get(ko);
      if (value !== undefined) {
        out[ko] = value;
      }
    }
    return out;
  }

  getKoValue(ko: string): KoValue | undefined {
    return this.scan.values.get(ko);
  }

  async setCapability(
    deviceId: string,
    capabilityId: string,
    value: string | number | boolean,
    origin?: { origin?: string; label?: string },
  ): Promise<void> {
    if (this.status !== "ready" || !this.client) {
      throw new ConnectionError("Runtime is not ready");
    }
    const { capability, ko } = resolveWritableCapability(
      this.devices,
      this.project?.datapoints ?? [],
      deviceId,
      capabilityId,
    );
    const encoded = encodeCapabilityValue(capability, value);
    this.client.writeKo(ko, encoded);
    this.emitRuntime({
      type: "write",
      deviceId,
      capabilityId: capability.id,
      kind: capability.kind,
      value,
      origin: origin?.origin,
      originLabel: origin?.label,
    });
  }

  async rescan(): Promise<void> {
    if (!this.client?.connected || !this.session) {
      throw new ConnectionError("Not connected");
    }
    await this.runScan(this.client);
  }

  diagnostics(): Diagnostics {
    return buildDiagnostics(this);
  }

  private async openSession(isReconnect: boolean): Promise<void> {
    if (this.opening) {
      return;
    }
    this.opening = true;
    this.clearReconnectTimer();
    this.teardownClient("reconnect");
    if (isReconnect) {
      this.session = undefined;
    }
    this.setStatus(isReconnect ? "reconnecting" : "connecting");
    const client = new QcClient(this.config, this.logger);
    this.client = client;
    const pendingSession = waitForSession(client);
    client.on("message", (message) => this.onMessage(message));
    client.on("error", (error: Error) => {
      this.lastError = error.message;
      this.lastFailureRetryable = !isGiraError(error) || error.retryable;
      this.setStatus("error");
      this.emitRuntime({ type: "error", message: this.lastError });
    });
    client.on("close", () => {
      if (!this.closed && this.lastFailureRetryable && client === this.client) {
        this.scheduleReconnect();
      }
    });
    try {
      await client.connect();
      this.setStatus("authenticating");
      const session = await pendingSession.promise;
      const previousProjectId = this.project?.projectId;
      this.session = session;
      this.emitRuntime({ type: "session", projectId: session.projectId });
      const projectChanged = previousProjectId !== session.projectId;
      const shouldReload = !this.project || projectChanged || !isReconnect;
      if (shouldReload) {
        if (projectChanged) {
          this.scan.reset();
        }
        this.setStatus("loading_project");
        const files = await downloadDiscoveryFiles(this.config, session, this.logger, undefined, {
          designId: this.config.designId ?? this.project?.designId,
          source: this.config.designId ? "cached" : this.project?.designSource,
        });
        this.project = buildProject(session, files);
        const rest = await maybeMergeRest(this.config, this.project, this.logger);
        this.project = rest.project;
        this.restAvailable = rest.restAvailable;
        if (rest.restToken) {
          this.restToken = rest.restToken;
        }
        this.emitRuntime({ type: "project", project: this.project });
      }
      await this.runScan(client);
      this.backoff = MIN_BACKOFF_MS;
      this.lastFailureRetryable = true;
      if (isReconnect) {
        this.lastReconnectAt = new Date().toISOString();
      }
    } catch (error) {
      pendingSession.cancel();
      this.lastError = error instanceof Error ? error.message : "connect failed";
      this.lastFailureRetryable = !isGiraError(error) || error.retryable;
      this.setStatus("error");
      this.emitRuntime({ type: "error", message: this.lastError });
      this.teardownClient("error");
      if (!this.closed && this.autoReconnect && this.lastFailureRetryable) {
        this.scheduleReconnect();
      }
      throw error;
    } finally {
      this.opening = false;
    }
  }

  private async runScan(client: QcClient): Promise<void> {
    this.setStatus("scanning");
    this.scanGeneration += 1;
    if (!(await this.scan.run(client, this.scanGeneration, this.scanTimeoutMs))) {
      return;
    }
    this.lastScanAt = new Date().toISOString();
    this.setStatus("ready");
    this.emitRuntime({ type: "ready" });
  }

  private onMessage(message: QcDecoded): void {
    const event = this.scan.handle(message);
    if (event) {
      this.emitRuntime(event);
    }
  }

  private teardownClient(reason: string): void {
    this.scan.abort(reason);
    if (!this.client) {
      return;
    }
    const client = this.client;
    this.client = undefined;
    client.removeAllListeners();
    client.on("error", () => undefined);
    client.disconnect();
  }

  private scheduleReconnect(): void {
    if (this.closed || !this.autoReconnect || this.reconnectTimer || this.opening) {
      return;
    }
    this.setStatus("reconnecting");
    const delay = this.backoff;
    this.backoff = Math.min(this.backoff * 2, MAX_BACKOFF_MS);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      void this.openSession(true).catch((error) => {
        this.logger.warn("Reconnect failed", {
          error: error instanceof Error ? error.message : "unknown",
        });
      });
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = undefined;
    }
  }

  private setStatus(status: ConnectionStatus): void {
    this.status = status;
    this.emitRuntime({ type: "status", status });
  }

  private emitRuntime(event: RuntimeEvent): void {
    this.emit("runtime", event);
  }
}
