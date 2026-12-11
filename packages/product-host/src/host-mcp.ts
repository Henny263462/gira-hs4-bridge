import type { IncomingMessage, ServerResponse } from "node:http";
import type { BridgeManager } from "./bridge.ts";
import type { InstanceControl } from "./instance.ts";
import { createMcpHttpHandler } from "./mcp-http.ts";
import type { FileStores } from "./persistence/stores.ts";

type McpHandler = (request: IncomingMessage, response: ServerResponse) => Promise<void>;

export function createDefaultMcpHandler(options: {
  stores: FileStores;
  version: string;
  primary: () => ReturnType<BridgeManager["primary"]>;
  subscribe: (
    listener: (id: string, event: { type: string } & Record<string, unknown>) => void,
  ) => () => void;
  integrations: () => unknown;
}): McpHandler {
  return createMcpHttpHandler({
    stores: options.stores,
    version: options.version,
    access: {
      origin: "mcp",
      getRuntime: () => options.primary(),
      subscribe: (listener) =>
        options.subscribe((_id, event) => listener(event as Parameters<typeof listener>[0])),
    },
    diagnostics: () => options.primary()?.diagnostics() ?? { status: "disconnected" },
    integrations: () => options.integrations(),
    rescan: async () => {
      const runtime = options.primary();
      if (!runtime) {
        throw new Error("No HomeServer connected");
      }
      await runtime.rescan();
    },
  });
}

function writeMcpDisabled(response: ServerResponse, message: string): void {
  response.writeHead(503, { "Content-Type": "application/json" });
  response.end(JSON.stringify({ error: { code: "McpDisabled", message } }));
}

export async function serveMcpRequest(
  options: { stores: FileStores; instance: InstanceControl; handleMcp?: McpHandler },
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const config = await options.stores.config.load();
  if (options.instance.mode === "client") {
    writeMcpDisabled(response, "MCP is served by the bridge server, not by a client instance");
    return;
  }
  if (config.mcp?.enabled === false) {
    writeMcpDisabled(response, "MCP is disabled in settings");
    return;
  }
  await options.handleMcp?.(request, response);
}

export function createMcpRoute(options: {
  stores: FileStores;
  instance: InstanceControl;
  handleMcp?: McpHandler;
}): McpHandler | undefined {
  if (!options.handleMcp) {
    return undefined;
  }
  return (request, response) => serveMcpRequest(options, request, response);
}
