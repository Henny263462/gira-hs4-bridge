import { describe, expect, it } from "vite-plus/test";
import { IntegrationRegistry } from "./integrations/registry.ts";

describe("integration registry", () => {
  it("treats distribution and embedded integrations separately", () => {
    const homebridge = new IntegrationRegistry("homebridge", [
      { id: "homebridge", version: "0.2.0" },
    ]);
    const listed = homebridge.list();
    expect(listed.find((item) => item.id === "homebridge")).toMatchObject({
      connection: "embedded",
      status: "active",
      version: "0.2.0",
    });
    expect(listed.find((item) => item.id === "homekit")).toBeUndefined();
    expect(listed.find((item) => item.id === "home-assistant")).toMatchObject({
      connection: "api",
      status: "available",
    });

    const standalone = new IntegrationRegistry("standalone", [{ id: "homekit", version: "0.1.0" }]);
    const items = standalone.list();
    expect(items.find((item) => item.id === "homekit")?.status).toBe("active");
    expect(items.find((item) => item.id === "homebridge")).toMatchObject({
      connection: "api",
      status: "available",
    });
    expect(items.some((item) => item.id === "standalone")).toBe(false);
  });
});
