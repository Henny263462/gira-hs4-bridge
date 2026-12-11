import { describe, expect, it } from "vite-plus/test";
import type { Device } from "@gira-hs/model";
import { mapDevice } from "./platform.ts";

function device(partial: Partial<Device> & Pick<Device, "semanticType" | "capabilities">): Device {
  return {
    id: "hs:device:1",
    definitionId: "1",
    templateId: "1-101_1",
    templateFamily: "1-101",
    name: "Lab",
    datapointIds: [],
    ...partial,
  };
}

describe("homebridge mapping", () => {
  it("maps lights to Lightbulb and dimmers with brightness", () => {
    expect(
      mapDevice(
        device({
          semanticType: "light",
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
        }),
      )?.service,
    ).toBe("Lightbulb");

    expect(
      mapDevice(
        device({
          semanticType: "dimmer",
          capabilities: [
            {
              id: "on:s",
              kind: "on",
              slot: "dim_s",
              ko: "3001",
              operations: ["toggle"],
              writable: true,
            },
            {
              id: "brightness:v",
              kind: "brightness",
              slot: "dim_val",
              ko: "3002",
              operations: ["set"],
              writable: true,
            },
          ],
        }),
      )?.characteristics.map((item) => item.characteristic),
    ).toEqual(["On", "Brightness"]);
  });

  it("maps WindowCovering with current/target/position state and optional tilt", () => {
    const covering = mapDevice(
      device({
        semanticType: "blind",
        capabilities: [
          {
            id: "pos",
            kind: "position",
            slot: "jal_lz",
            ko: "4001",
            operations: ["set"],
            writable: true,
          },
          {
            id: "tilt",
            kind: "tilt",
            slot: "jal_kz",
            ko: "4002",
            operations: ["set"],
            writable: true,
          },
        ],
      }),
    );
    expect(covering?.service).toBe("WindowCovering");
    expect(covering?.characteristics.map((item) => item.characteristic)).toEqual([
      "CurrentPosition",
      "TargetPosition",
      "PositionState",
      "CurrentHorizontalTiltAngle",
      "TargetHorizontalTiltAngle",
    ]);
  });

  it("does not map unresolved capabilities", () => {
    expect(
      mapDevice(
        device({
          semanticType: "light",
          capabilities: [
            { id: "on:switch", kind: "on", slot: "switch", operations: ["toggle"], writable: true },
          ],
        }),
      ),
    ).toBeUndefined();
  });
});
