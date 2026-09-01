import { describe, expect, it } from "vite-plus/test";
import { deviceId, koId, parseDeviceId, parseKoId } from "./ids.ts";
import { isVisible, parseGroupMask } from "./visibility.ts";
import { redactQcFields, redactUrl } from "./redact.ts";
import { templateFamily } from "./template-family.ts";
import { isUsableCapability, isWritableCapability } from "./capabilities.ts";

describe("ids", () => {
  it("builds stable device and KO identifiers", () => {
    expect(deviceId("101")).toBe("hs:device:101");
    expect(koId("2242")).toBe("hs:ko:2242");
    expect(parseDeviceId("hs:device:101")).toBe("101");
    expect(parseKoId("hs:ko:2242")).toBe("2242");
  });
});

describe("visibility", () => {
  it("requires visibleinqc > 0 and the user-group bit", () => {
    expect(isVisible(1, 1n, 1)).toBe(true);
    expect(isVisible(0, 1n, 1)).toBe(false);
    expect(isVisible(1, 2n, 1)).toBe(false);
    expect(isVisible(1, 2n, 2)).toBe(true);
    expect(parseGroupMask("1")).toBe(1n);
  });
});

describe("redaction", () => {
  it("redacts session query strings and type-93 secrets", () => {
    expect(redactUrl("https://hs.local/quad/client/client_project.xml?abc123session")).toContain(
      "?[redacted]",
    );
    expect(redactUrl("https://hs.local/api/v2/uiconfig?token=supersecret")).toContain("redacted");
    const fields = redactQcFields(93, ["sess", "pid", "1", "0", "1", "syspw", "id"]);
    expect(fields[0]).toContain("[redacted]");
    expect(fields[5]).toContain("[redacted]");
  });
});

describe("template family", () => {
  it("strips a trailing variant suffix", () => {
    expect(templateFamily("1-101_1")).toBe("1-101");
    expect(templateFamily("0-3_2")).toBe("0-3");
    expect(templateFamily("5-21")).toBe("5-21");
  });
});

describe("capabilities", () => {
  it("requires a resolved KO before a capability is usable", () => {
    expect(
      isUsableCapability({
        id: "on:switch",
        kind: "on",
        slot: "switch",
        operations: ["toggle"],
        writable: true,
      }),
    ).toBe(false);
    expect(
      isWritableCapability(
        {
          id: "on:switch",
          kind: "on",
          slot: "switch",
          ko: "2242",
          operations: ["toggle"],
          writable: true,
        },
        [{ id: "hs:ko:2242", ko: "2242", slot: "switch", readable: true, writable: true }],
      ),
    ).toBe(true);
  });
});
