import { EventEmitter } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vite-plus/test";
import { ActivityLog } from "./activity.ts";
import type { BridgeManager } from "./bridge.ts";

const HOUR = 3_600_000;

function fakeBridge() {
  const device = {
    id: "light-1",
    name: "Kitchen light",
    capabilities: [
      { id: "on", kind: "on", ko: "10" },
      { id: "temp", kind: "current_temperature", ko: "20" },
      { id: "dim", kind: "momentary", ko: "30" },
    ],
  };
  const runtime = { devices: [device], allDevices: [device], project: { placements: [] } };
  const bridge = new EventEmitter() as EventEmitter & { get: (id: string) => unknown };
  bridge.get = () => runtime;
  return bridge as unknown as BridgeManager;
}

describe("ActivityLog", () => {
  it("records live changes, skips unchanged values, scan seeds and momentary kinds", () => {
    let now = Date.parse("2026-12-10T12:00:00Z");
    const log = new ActivityLog({ now: () => now });
    const bridge = fakeBridge();
    log.attach(bridge);
    const state = (ko: string, value: number, source = "live") =>
      bridge.emit("event", "c1", { type: "state", ko, value, source });

    state("10", 0, "scan");
    state("10", 1);
    state("10", 1);
    state("20", 21.5);
    state("30", 1);
    bridge.emit("event", "c1", {
      type: "write",
      deviceId: "light-1",
      capabilityId: "on",
      kind: "on",
      value: 0,
      origin: "homekit",
    });

    const result = log.query();
    expect(result.items.map((item) => item.kind)).toEqual(["command", "measurement", "state"]);
    expect(result.items[2]).toMatchObject({ value: 1, previous: 0, deviceName: "Kitchen light" });
    expect(result.items[0]?.origin).toBe("homekit");
    expect(result.counts).toEqual({ state: 1, measurement: 1, command: 1, connection: 0 });

    const onlyState = log.query({ kinds: ["state"] });
    expect(onlyState.total).toBe(1);
    expect(onlyState.counts.command).toBe(1);

    now += 13 * HOUR;
    expect(log.query().total).toBe(0);
  });

  it("records connection changes but not the first ready", () => {
    const log = new ActivityLog();
    const bridge = fakeBridge();
    log.attach(bridge);
    for (const status of ["connecting", "ready", "ready", "reconnecting", "ready"]) {
      bridge.emit("event", "c1", { type: "status", status });
    }
    expect(log.query().items.map((item) => item.status)).toEqual(["ready", "reconnecting"]);
  });

  it("persists to JSONL and reloads within the retention window", async () => {
    const dir = await mkdtemp(join(tmpdir(), "activity-"));
    try {
      const file = join(dir, "activity.jsonl");
      const first = new ActivityLog({ file });
      first.record({ kind: "state", deviceId: "a", value: 1 });
      first.record({ kind: "command", deviceId: "a", value: 0, origin: "web" });
      await first.close();
      expect((await readFile(file, "utf8")).trim().split("\n")).toHaveLength(2);

      const second = new ActivityLog({ file });
      await second.load();
      const result = second.query();
      expect(result.total).toBe(2);
      expect(second.record({ kind: "state", deviceId: "b", value: 1 }).id).toBe(3);
      await second.close();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
