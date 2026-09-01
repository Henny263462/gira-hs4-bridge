# API Keys

Nur gehashed persistiert (`SHA-256` des Tokens). Der Klartext-Token wird ausschließlich bei `POST /api/v1/api-keys` einmal zurückgegeben.

## Modell

```ts
interface ApiKeyMetadata {
  id: string;
  name: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt?: string;
}
```

## Scopes

`devices:read`, `devices:write`, `rooms:read`, `diagnostics:read`, `integrations:read`, `admin`, `mcp`, `mcp:read`, `mcp:write`

Presets in der UI: Read Only, Home Automation, Full Access, MCP, Custom.

UI: Developer → API Keys.
