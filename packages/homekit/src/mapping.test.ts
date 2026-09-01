import { describe, expect, it } from "vite-plus/test";
import { mapHomeKitDevice } from "./index.ts";

describe("standalone homekit mapping", () => {
  it("maps the same basic device set as Homebridge", () => {
    expect(
      mapHomeKitDevice({
        semanticType: "dimmer",
        capabilities: [
          { kind: "on", ko: "1" },
          { kind: "brightness", ko: "2" },
        ],
      })?.characteristics.map((item) => item.characteristic),
    ).toEqual(["On", "Brightness"]);
    expect(
      mapHomeKitDevice({
        semanticType: "blind",
        capabilities: [{ kind: "position", ko: "3" }],
      })?.service,
    ).toBe("WindowCovering");
    expect(
      mapHomeKitDevice({
        semanticType: "light",
        capabilities: [{ kind: "on" }],
      }),
    ).toBeUndefined();
  });
});
