import { describe, expect, it } from "vite-plus/test";
import {
  API_KEY_PRESETS,
  API_PREFIX,
  API_VERSION,
  MCP_HTTP_PATH,
  OPENAPI_DOCUMENT,
} from "./index.ts";

describe("api contract", () => {
  it("versions the HTTP prefix and websocket event names", () => {
    expect(API_PREFIX).toBe("/api/v1");
    expect(API_VERSION).toBe("v1");
    expect(MCP_HTTP_PATH).toBe("/mcp");
  });

  it("exposes API key presets without granting admin by default", () => {
    expect(API_KEY_PRESETS["read-only"].scopes).not.toContain("admin");
    expect(API_KEY_PRESETS.automation.scopes).toContain("devices:write");
    expect(API_KEY_PRESETS.mcp.scopes).toContain("mcp:write");
  });

  it("serves OpenAPI from the same contract module", () => {
    expect(OPENAPI_DOCUMENT.openapi).toBe("3.1.0");
    expect(OPENAPI_DOCUMENT.paths[`${API_PREFIX}/host`]).toBeDefined();
    expect(OPENAPI_DOCUMENT.paths[`${API_PREFIX}/api-keys`]).toBeDefined();
  });
});
