import { describe, expect, it } from "vite-plus/test";
import { API_PREFIX, API_VERSION } from "./index.ts";

describe("api contract", () => {
  it("versions the HTTP prefix and websocket event names", () => {
    expect(API_PREFIX).toBe("/api/v1");
    expect(API_VERSION).toBe("v1");
  });
});
