import { describe, expect, it } from "vite-plus/test";
import type { ParsedDeviceDefinition } from "@gira-hs/project-parser";
import { applyCatalog } from "./catalog.ts";

const switchDevice: ParsedDeviceDefinition = {
  id: "101",
  name: "Lab Light",
  template: "1-101_1",
  connects: [{ slot: "switch", tag: "2242", ko: "2242" }],
  parameters: [],
};

describe("template catalog", () => {
  it("maps known families to semantic capabilities", () => {
    const result = applyCatalog(switchDevice, {
      id: "1-101_1",
      slots: new Map([
        ["switch", { slot: "switch", readable: true, writable: true, operations: ["toggle"] }],
      ]),
    });
    expect(result.semanticType).toBe("switch");
    expect(result.unknown).toBe(false);
    expect(result.capabilities[0]?.kind).toBe("on");
    expect(result.capabilities[0]?.writable).toBe(true);
  });

  it("keeps unknown templates with generic slots", () => {
    const device: ParsedDeviceDefinition = {
      id: "109",
      name: "Unknown Widget",
      template: "9-99_1",
      connects: [{ slot: "slot_x", tag: "9001", ko: "9001" }],
      parameters: [],
    };
    const result = applyCatalog(device, {
      id: "9-99_1",
      slots: new Map([
        ["slot_x", { slot: "slot_x", readable: true, writable: true, operations: ["set"] }],
      ]),
    });
    expect(result.semanticType).toBe("unknown");
    expect(result.unknown).toBe(true);
    expect(result.capabilities).toHaveLength(1);
  });
});
