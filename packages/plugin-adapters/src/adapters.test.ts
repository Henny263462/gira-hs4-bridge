import { describe, expect, it } from "vite-plus/test";
import { assertNoPluginExecution, inventoryPlugins } from "./adapters.ts";

describe("plugin adapters", () => {
  it("inventories known classes without executing assemblies", () => {
    const result = inventoryPlugins([
      {
        className: "hs_client_camera.QuadCamera",
        assembly: "hs_client_camera_client.dll",
        groupMask: 1n,
        visibleInQc: 1,
        supported: false,
      },
    ]);
    expect(result[0]?.supported).toBe(true);
    expect(() => assertNoPluginExecution("hs_client_camera_client.dll")).toThrow(/Refusing/);
  });
});
