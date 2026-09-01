import { describe, expect, it } from "vite-plus/test";
import { mapHomeKitDevice } from "@gira-hs/integration-sdk";
import { canUseMcpTool, executeMcpTool } from "./tools.ts";
import type { BridgeDevice, BridgeSource } from "@gira-hs/integration-sdk";

function source(devices: BridgeDevice[]): BridgeSource {
  return {
    start: async () => {},
    stop: async () => {},
    getDevices: async () => devices,
    getDevice: async (id) => devices.find((item) => item.id === id),
    getRooms: async () => [{ id: "r1", name: "Lab", floorId: "f1" }],
    getState: async (deviceId) => ({ deviceId, values: { on: 1 } }),
    setCapability: async () => {},
    subscribe: () => () => {},
  };
}

describe("mcp tools", () => {
  const light: BridgeDevice = {
    id: "hs:device:42",
    name: "Light",
    templateId: "1-101_1",
    semanticType: "light",
    roomIds: ["r1"],
    capabilities: [{ id: "on:switch", kind: "on", writable: true, ko: "2242" }],
  };

  it("reads devices and rejects writes without scope", async () => {
    expect(canUseMcpTool(["devices:read"], "list_devices")).toBe(true);
    expect(canUseMcpTool(["devices:read"], "set_device_capability")).toBe(false);
    expect(canUseMcpTool(["mcp:read"], "list_devices")).toBe(true);
    expect(canUseMcpTool(["mcp:read"], "set_device_capability")).toBe(false);
    expect(canUseMcpTool(["mcp:write"], "set_device_capability")).toBe(true);
    const listed = (await executeMcpTool(source([light]), "list_devices", {
      semantic_type: "light",
    })) as BridgeDevice[];
    expect(listed).toHaveLength(1);
    await expect(
      executeMcpTool(source([light]), "set_device_capability", {
        device_id: "hs:device:42",
        capability: "on",
        value: 0,
      }),
    ).resolves.toEqual({ ok: true });
  });
});

describe("homekit mapping via mcp package consumers", () => {
  it("keeps mapping on the normalized model", () => {
    expect(
      mapHomeKitDevice({
        semanticType: "light",
        capabilities: [{ kind: "on", ko: "1" }],
      })?.service,
    ).toBe("Lightbulb");
  });
});
