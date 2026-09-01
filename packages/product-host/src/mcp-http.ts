import type { IncomingMessage, ServerResponse } from "node:http";
import type { ApiKeyScope } from "@gira-hs/api-contract";
import { EmbeddedBridgeSource } from "@gira-hs/integration-sdk";
import type { EmbeddedBridgeAccess } from "@gira-hs/integration-sdk";
import { handleMcpHttpRequest } from "@gira-hs/mcp";
import { lookupApiKey } from "./persistence/api-keys.ts";
import { hasScope } from "./auth/scopes.ts";
import type { FileStores } from "./persistence/stores.ts";

export function createMcpHttpHandler(options: {
  stores: FileStores;
  version: string;
  access: EmbeddedBridgeAccess;
  diagnostics: () => unknown;
  integrations: () => unknown;
  rescan: () => Promise<void>;
}) {
  const source = new EmbeddedBridgeSource(options.access);
  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const header = request.headers.authorization;
    if (typeof header !== "string" || !header.startsWith("Bearer ")) {
      response.writeHead(401, { "Content-Type": "application/json" });
      response.end(
        JSON.stringify({ error: { code: "AuthenticationError", message: "API key required" } }),
      );
      return;
    }
    const key = await lookupApiKey(options.stores, header.slice("Bearer ".length).trim());
    if (!key) {
      response.writeHead(401, { "Content-Type": "application/json" });
      response.end(
        JSON.stringify({ error: { code: "AuthenticationError", message: "Invalid API key" } }),
      );
      return;
    }
    const principal = { kind: "service" as const, tokenId: key.id, scopes: key.scopes };
    if (!hasScope(principal, "mcp:read") && !hasScope(principal, "mcp")) {
      response.writeHead(403, { "Content-Type": "application/json" });
      response.end(
        JSON.stringify({ error: { code: "AuthenticationError", message: "MCP scope required" } }),
      );
      return;
    }
    await source.start();
    await handleMcpHttpRequest(request, response, {
      source,
      version: options.version,
      scopes: key.scopes as ApiKeyScope[],
      diagnostics: options.diagnostics,
      integrations: options.integrations,
      rescan: options.rescan,
    });
  };
}
