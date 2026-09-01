import type { ApiKeyScope } from "@gira-hs/api-contract";
import type { AuthPrincipal } from "./principal.ts";

export function hasScope(principal: AuthPrincipal | null, scope: ApiKeyScope): boolean {
  if (!principal) {
    return false;
  }
  if (principal.kind === "session") {
    return true;
  }
  const scopes = principal.scopes;
  if (scopes.includes("admin")) {
    return true;
  }
  if (scopes.includes(scope)) {
    return true;
  }
  if ((scope === "mcp:read" || scope === "mcp:write") && scopes.includes("mcp")) {
    return true;
  }
  return false;
}

export function requireAnyScope(principal: AuthPrincipal | null, scopes: ApiKeyScope[]): boolean {
  return scopes.some((scope) => hasScope(principal, scope));
}
