import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { ApiKeyScope } from "@gira-hs/api-contract";
import type { BridgeSource } from "@gira-hs/integration-sdk";
import { canUseMcpTool, executeMcpTool, MCP_TOOL_NAMES } from "./tools.ts";

export interface GiraMcpOptions {
  source: BridgeSource;
  version?: string;
  scopes: readonly ApiKeyScope[];
  diagnostics?: () => unknown;
  integrations?: () => unknown;
  rescan?: () => Promise<void>;
}

function text(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
}

function deny() {
  return {
    isError: true as const,
    content: [{ type: "text" as const, text: "Insufficient MCP scope" }],
  };
}

export function createGiraMcpServer(options: GiraMcpOptions): McpServer {
  const server = new McpServer({
    name: "gira-hs",
    version: options.version ?? "0.1.0",
  });
  const extra = {
    diagnostics: options.diagnostics,
    integrations: options.integrations,
    rescan: options.rescan,
  };

  const run = async (tool: (typeof MCP_TOOL_NAMES)[number], args: Record<string, unknown>) => {
    if (!canUseMcpTool(options.scopes, tool)) {
      return deny();
    }
    try {
      return text(await executeMcpTool(options.source, tool, args, extra));
    } catch (error) {
      return {
        isError: true as const,
        content: [
          { type: "text" as const, text: error instanceof Error ? error.message : "error" },
        ],
      };
    }
  };

  server.tool("list_rooms", "List visible rooms", {}, async () => run("list_rooms", {}));
  server.tool(
    "list_devices",
    "List devices from the normalized model",
    { room_id: z.string().optional(), semantic_type: z.string().optional() },
    async (args) => run("list_devices", args),
  );
  server.tool("get_device", "Get one device", { device_id: z.string() }, async (args) =>
    run("get_device", args),
  );
  server.tool(
    "get_device_state",
    "Get capability-keyed device state",
    { device_id: z.string() },
    async (args) => run("get_device_state", args),
  );
  server.tool(
    "set_device_capability",
    "Write a writable capability",
    {
      device_id: z.string(),
      capability: z.string(),
      value: z.union([z.string(), z.number(), z.boolean()]),
    },
    async (args) => run("set_device_capability", args),
  );
  server.tool("rescan_devices", "Repeat HomeServer discovery", {}, async () =>
    run("rescan_devices", {}),
  );
  server.tool("get_diagnostics", "Diagnostics without secrets", {}, async () =>
    run("get_diagnostics", {}),
  );
  server.tool("list_integrations", "List integration registry", {}, async () =>
    run("list_integrations", {}),
  );

  server.resource("rooms", "gira://rooms", async () => ({
    contents: [{ uri: "gira://rooms", text: JSON.stringify(await options.source.getRooms()) }],
  }));
  server.resource("devices", "gira://devices", async () => ({
    contents: [{ uri: "gira://devices", text: JSON.stringify(await options.source.getDevices()) }],
  }));
  server.resource("diagnostics", "gira://diagnostics", async () => ({
    contents: [
      {
        uri: "gira://diagnostics",
        text: JSON.stringify(options.diagnostics?.() ?? { status: "unknown" }),
      },
    ],
  }));
  server.resource("device", "gira://devices/{id}", async (uri) => {
    const id = String(uri).replace("gira://devices/", "");
    const device = await options.source.getDevice(id);
    return {
      contents: [{ uri: String(uri), text: JSON.stringify(device ?? null) }],
    };
  });

  return server;
}
