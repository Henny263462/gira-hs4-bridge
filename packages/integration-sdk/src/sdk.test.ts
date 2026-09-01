import { describe, expect, it } from "vite-plus/test";
import { createLogger } from "@gira-hs/model";
import { GiraRuntime } from "@gira-hs/runtime";
import { createIntegrationContext } from "./sdk.ts";

describe("integration sdk", () => {
  it("exposes runtime helpers without Homebridge types", () => {
    const runtime = new GiraRuntime({
      id: "x",
      name: "x",
      host: "127.0.0.1",
      port: 443,
      username: "u",
      password: "p",
      tls: { fingerprintSha256: "ab" },
    });
    const context = createIntegrationContext(runtime, createLogger({ name: "test" }));
    expect(context.getDevices()).toEqual([]);
    expect(context.getRooms()).toEqual([]);
  });
});
