import type { IncomingMessage, ServerResponse } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createGiraMcpServer, type GiraMcpOptions } from "./server.ts";

export async function handleMcpHttpRequest(
  request: IncomingMessage,
  response: ServerResponse,
  options: GiraMcpOptions,
): Promise<void> {
  const server = createGiraMcpServer(options);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  await server.connect(transport);
  await transport.handleRequest(request, response);
}
