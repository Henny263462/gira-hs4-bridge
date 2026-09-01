import { describe, expect, it } from "vite-plus/test";
import { mapDevice } from "./platform.ts";
import type { Device } from "@gira-hs/model";

describe("homebridge mapping", () => {
  it("maps switches and dimmers only when capabilities exist", () => {
    const light: Device = {
      id: "hs:device:101",
      definitionId: "101",
      templateId: "1-101_1",
      templateFamily: "1-101",
      name: "Lab Light",
      datapointIds: ["hs:ko:2242"],
      capabilities: [
        {
          id: "on:switch",
          kind: "on",
          slot: "switch",
          ko: "2242",
          operations: ["toggle"],
          writable: true,
        },
      ],
      semanticType: "switch",
    };
    expect(mapDevice(light)?.service).toBe("Switch");

    const unknown: Device = {
      ...light,
      id: "hs:device:109",
      semanticType: "unknown",
      capabilities: [
        {
          id: "generic:slot_x",
          kind: "generic",
          slot: "slot_x",
          ko: "9001",
          operations: ["set"],
          writable: true,
        },
      ],
    };
    expect(mapDevice(unknown)).toBeUndefined();
  });

  it("maps blinds to WindowCovering", () => {
    const blind: Device = {
      id: "hs:device:103",
      definitionId: "103",
      templateId: "0-3_2",
      templateFamily: "0-3",
      name: "Lab Blind",
      datapointIds: ["hs:ko:4001"],
      capabilities: [
        {
          id: "position:jal_lz",
          kind: "position",
          slot: "jal_lz",
          ko: "4001",
          operations: ["set"],
          writable: true,
        },
      ],
      semanticType: "blind",
    };
    expect(mapDevice(blind)?.service).toBe("WindowCovering");
  });
});
