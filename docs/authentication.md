# Authentifizierung

## Web UI

Lokale Benutzer, Session-Cookie (`HttpOnly`, `SameSite=Lax`), CSRF, Origin-Prüfung. Kein API-Key im Browser.

## API Keys

Für SDK, MCP, Home Assistant/ioBroker/Homebridge external und Custom Clients.

`Authorization: Bearer gira_…` → SHA-256 Lookup → Service Principal mit Scopes.

## Embedded Integrationen

Direkter `EmbeddedBridgeSource`-Zugriff, kein API-Key.

## MCP remote

API-Key mit `mcp` / `mcp:read` / `mcp:write`. Unauthentifizierte HTTP-MCP-Requests werden abgelehnt.
