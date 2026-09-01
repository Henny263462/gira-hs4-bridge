import { describe, expect, it } from "vite-plus/test";
import { jsonSafe } from "./json.ts";

describe("jsonSafe", () => {
  it("turns bigint group masks into decimal strings", () => {
    expect(jsonSafe({ groupMask: 1n, nested: [{ groupMask: 1n << 32n }] })).toEqual({
      groupMask: "1",
      nested: [{ groupMask: "4294967296" }],
    });
  });
});
