import { EventEmitter } from "node:events";
import {
  ConnectionError,
  createLogger,
  DiscoveryError,
  isGiraError,
  isWritableCapability,
  UnsupportedCapabilityError,
  WriteRejectedError,
} from "@gira-hs/model";
import type {
  Capability,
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

export type RuntimeEvent =
  | { type: "status"; status: ConnectionStatus }
  | { type: "session"; projectId: string }
  | { type: "project"; project: Project }
  | {
      type: "state";
      ko: string;
      value: KoValue;
      source: "scan" | "live";
      generation?: number;
    }
  | { type: "ready" }
  | { type: "error"; message: string }
  | {
      type: "write";
      deviceId: string;
      capabilityId: string;
      kind: string;
      value: string | number | boolean;
      origin?: string;
      originLabel?: string;
    };

const MIN_BACKOFF_MS = 3_000;
const MAX_BACKOFF_MS = 30_000;
const SCAN_TIMEOUT_MS = 20_000;
const SESSION_TIMEOUT_MS = 10_000;

export interface RuntimeOptions {
  logger?: Logger;
  autoReconnect?: boolean;
  scanTimeoutMs?: number;
}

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
  private readonly values = new Map<string, KoValue>();
  /** Devices the user hid. They vanish from `devices` and cannot be written. */
  private excluded = new Set<string>();
  private pendingScan = new Map<string, KoValue>();
  private scanningGeneration: number | undefined;
  private client: QcClient | undefined;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;
  private backoff = MIN_BACKOFF_MS;
  private closed = false;
  private opening = false;
  private lastFailureRetryable = true;
  private readonly logger: Logger;
  private readonly autoReconnect: boolean;
  private readonly scanTimeoutMs: number;
  private scanWaiter:
    | { resolve: () => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }
    | undefined;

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

  /** Visible devices: everything integrations, the API and HomeKit may use. */
  get devices(): Device[] {
    const all = this.project?.devices ?? [];
    return this.excluded.size ? all.filter((device) => !this.excluded.has(device.id)) : all;
  }

  /** All devices including the ones the user hid. */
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
      const value = this.values.get(ko);
      if (value !== undefined) {
        out[ko] = value;
      }
    }
    return out;
  }

  getKoValue(ko: string): KoValue | undefined {
    return this.values.get(ko);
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
    const device = this.devices.find((item) => item.id === deviceId);
    if (!device) {
      throw new UnsupportedCapabilityError(`Unknown device ${deviceId}`);
    }
    const capability = device.capabilities.find(
      (item) => item.id === capabilityId || item.kind === capabilityId,
    );
    if (!capability) {
      throw new UnsupportedCapabilityError(`Capability ${capabilityId} is not on ${deviceId}`);
    }
    this.assertWritable(capability);
    const ko = capability.ko;
    if (!ko) {
      throw new WriteRejectedError(`Capability ${capability.id} has no KO`);
    }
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
    return {
      status: this.status,
      homeserverVersion: this.homeserverVersion,
      projectId: this.session?.projectId,
      userGroup: this.session?.userGroup,
      designId: this.project?.designId,
      designSource: this.project?.designSource,
      roomCount: this.project?.rooms.length ?? 0,
      deviceCount: this.project?.devices.length ?? 0,
      hiddenDeviceCount:
        (this.project?.deviceDefinitions.length ?? 0) - (this.project?.devices.length ?? 0),
      datapointCount: this.project?.datapoints.length ?? 0,
      unknownTemplateCount: this.project?.unknownTemplates.length ?? 0,
      unresolvedConnectCount: this.project?.unresolvedConnects.length ?? 0,
      pluginInstanceCount: this.project?.plugins.length ?? 0,
      restAvailable: this.restAvailable,
      scanGeneration: this.scanGeneration,
      lastScanAt: this.lastScanAt,
      lastReconnectAt: this.lastReconnectAt,
      lastError: this.lastError,
    };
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
    let sessionTimer: ReturnType<typeof setTimeout> | undefined;
    const sessionPromise = new Promise<QcSession>((resolve, reject) => {
      sessionTimer = setTimeout(
        () => reject(new ConnectionError("Timed out waiting for type 93")),
        SESSION_TIMEOUT_MS,
      );
      client.once("session", (session) => {
        if (sessionTimer) {
          clearTimeout(sessionTimer);
          sessionTimer = undefined;
        }
        resolve(session);
      });
    });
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
      const session = await sessionPromise;
      const previousProjectId = this.project?.projectId;
      this.session = session;
      this.emitRuntime({ type: "session", projectId: session.projectId });
      const projectChanged = previousProjectId !== session.projectId;
      const shouldReload = !this.project || projectChanged || !isReconnect;
      if (shouldReload) {
        if (projectChanged) {
          this.values.clear();
          this.pendingScan.clear();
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
      if (sessionTimer) {
        clearTimeout(sessionTimer);
        sessionTimer = undefined;
      }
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
    const generation = this.scanGeneration;
    this.scanningGeneration = generation;
    this.pendingScan = new Map();
    try {
      await new Promise<void>((resolve, reject) => {
        this.scanWaiter = {
          resolve,
          reject,
          timer: setTimeout(() => {
            reject(new DiscoveryError("Timed out waiting for type 95", { retryable: true }));
          }, this.scanTimeoutMs),
        };
        client.requestScan();
      });
    } catch (error) {
      if (this.scanningGeneration === generation) {
        this.scanningGeneration = undefined;
        this.pendingScan.clear();
      }
      throw error;
    } finally {
      if (this.scanWaiter) {
        clearTimeout(this.scanWaiter.timer);
        this.scanWaiter = undefined;
      }
    }
    if (this.scanningGeneration !== generation) {
      return;
    }
    this.values.clear();
    for (const [ko, value] of this.pendingScan) {
      this.values.set(ko, value);
    }
    this.pendingScan.clear();
    this.scanningGeneration = undefined;
    this.lastScanAt = new Date().toISOString();
    this.setStatus("ready");
    this.emitRuntime({ type: "ready" });
  }

  private onMessage(message: QcDecoded): void {
    if (message.type === 2 && "ko" in message) {
      if (this.scanningGeneration !== undefined) {
        this.pendingScan.set(message.ko, message.value);
        this.emitRuntime({
          type: "state",
          ko: message.ko,
          value: message.value,
          source: "scan",
          generation: this.scanningGeneration,
        });
      }
      return;
    }
    if (message.type === 1 && "ko" in message) {
      this.values.set(message.ko, message.value);
      this.emitRuntime({ type: "state", ko: message.ko, value: message.value, source: "live" });
      return;
    }
    if (message.type === 95) {
      this.scanWaiter?.resolve();
    }
  }

  private assertWritable(capability: Capability): void {
    if (!isWritableCapability(capability, this.project?.datapoints ?? [])) {
      throw new WriteRejectedError(`Capability ${capability.id} is not writable`);
    }
  }

  private teardownClient(reason: string): void {
    if (this.scanWaiter) {
      clearTimeout(this.scanWaiter.timer);
      this.scanWaiter.reject(new ConnectionError(`Scan aborted (${reason})`));
      this.scanWaiter = undefined;
    }
    this.scanningGeneration = undefined;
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

export function encodeCapabilityValue(
  capability: Capability,
  value: string | number | boolean,
): string | number {
  if (typeof value === "boolean") {
    return value ? 1 : 0;
  }
  if (capability.kind === "on" || capability.kind === "binary") {
    if (value === "true" || value === "on") return 1;
    if (value === "false" || value === "off") return 0;
  }
  return value;
}
