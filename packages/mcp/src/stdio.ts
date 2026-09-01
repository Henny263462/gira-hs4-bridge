import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { RemoteBridgeSource } from "@gira-hs/integration-sdk";
import { createGiraMcpServer } from "./server.ts";

export async function startStdioMcp(): Promise<void> {
  const baseUrl = process.env.GIRA_HS_URL ?? process.env.GIRA_BASE_URL;
  const apiKey = process.env.GIRA_HS_API_KEY ?? process.env.GIRA_API_KEY;
  if (!baseUrl || !apiKey) {
    throw new Error("GIRA_HS_URL and GIRA_HS_API_KEY are required for MCP stdio");
  }
  const source = new RemoteBridgeSource({ baseUrl, apiKey });
  await source.start();
  const server = createGiraMcpServer({
    source,
    scopes: [
      "mcp",
      "mcp:read",
      "mcp:write",
      "devices:read",
      "devices:write",
      "rooms:read",
      "diagnostics:read",
      "integrations:read",
    ],
  });
  const transport = new StdioServerTransport();
  await server.connect(transport);
}
