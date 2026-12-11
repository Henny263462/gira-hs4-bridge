import type { HostDistribution, InstanceMode, ProductHostMode } from "./instance.ts";

export type AuthRole = "admin";

export type ApiKeyScope =
  | "devices:read"
  | "devices:write"
  | "rooms:read"
  | "diagnostics:read"
  | "integrations:read"
  | "admin"
  | "mcp"
  | "mcp:read"
  | "mcp:write";

export const API_KEY_SCOPES: readonly ApiKeyScope[] = [
  "devices:read",
  "devices:write",
  "rooms:read",
  "diagnostics:read",
  "integrations:read",
  "admin",
  "mcp",
  "mcp:read",
  "mcp:write",
] as const;

export const API_KEY_PRESETS = {
  "read-only": {
    id: "read-only",
    name: "Read Only",
    scopes: ["devices:read", "rooms:read", "diagnostics:read", "integrations:read"],
  },
  automation: {
    id: "automation",
    name: "Home Automation",
    scopes: [
      "devices:read",
      "devices:write",
      "rooms:read",
      "diagnostics:read",
      "integrations:read",
    ],
  },
  "full-access": {
    id: "full-access",
    name: "Full Access",
    scopes: ["admin"],
  },
  mcp: {
    id: "mcp",
    name: "MCP",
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
  },
  custom: {
    id: "custom",
    name: "Custom",
    scopes: [],
  },
} as const satisfies Record<string, { id: string; name: string; scopes: ApiKeyScope[] }>;

export type ApiKeyPresetId = keyof typeof API_KEY_PRESETS;

export interface AuthStatusResponse {
  setupRequired: boolean;
  authenticated: boolean;
  username?: string;
  role?: AuthRole;
  distribution: HostDistribution;
  hostMode: ProductHostMode;
  instanceMode: InstanceMode;
  setupCodeRequired?: boolean;
}

export interface LoginBody {
  username: string;
  password: string;
}

export interface SetupBody {
  username: string;
  password: string;
  passwordConfirm: string;
  setupCode?: string;
}

export interface ChangePasswordBody {
  currentPassword: string;
  newPassword: string;
}

export interface ApiKeyMetadata {
  id: string;
  name: string;
  scopes: ApiKeyScope[];
  createdAt: string;
  lastUsedAt?: string;
  prefix: string;
}

export type ApiKeyResponse = ApiKeyMetadata;

export interface ApiKeyCreateBody {
  name: string;
  scopes: ApiKeyScope[];
  preset?: ApiKeyPresetId;
}

export interface ApiKeyCreateResponse extends ApiKeyMetadata {
  token: string;
}

export interface ApiKeyPatchBody {
  name?: string;
  scopes?: ApiKeyScope[];
}

export interface ApiKeyListResponse {
  items: ApiKeyMetadata[];
}
