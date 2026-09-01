import { describe, expect, it } from "vite-plus/test";
import type { Device } from "@gira-hs/model";
import { mergeRestIntoDevices } from "./client.ts";

describe("REST merge", () => {
  it("enriches matching QC devices and never removes them", () => {
    const devices: Device[] = [
      {
        id: "hs:device:101",
        definitionId: "101",
        templateId: "1-101_1",
        templateFamily: "1-101",
        name: "Lab Light",
        datapointIds: ["hs:ko:2242"],
        capabilities: [],
        semanticType: "switch",
      },
      {
        id: "hs:device:109",
        definitionId: "109",
        templateId: "9-99_1",
        templateFamily: "9-99",
        name: "Unknown",
        datapointIds: ["hs:ko:9001"],
        capabilities: [],
        semanticType: "unknown",
      },
    ];
    const merged = mergeRestIntoDevices(devices, [
      { uid: "f101", dataPoints: [{ uid: "a2242", canWrite: true, canRead: true }] },
    ]);
    expect(merged).toHaveLength(2);
    expect(merged[0]?.restFunctionId).toBe("rest:fn:f101");
    expect(merged[1]?.restFunctionId).toBeUndefined();
  });
});
