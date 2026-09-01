import type { ApiKeyScope, AuthRole } from "@gira-hs/api-contract";

export type AuthPrincipal =
  | { kind: "session"; userId: string; username: string; role: AuthRole }
  | { kind: "service"; tokenId: string; scopes: ApiKeyScope[] };
