# MCP

Paket: `@gira-hs/mcp`. Spricht niemals QC. Pfad: BridgeSource → normalisiertes Modell → Runtime.

## Transports

- stdio: `gira-hs-mcp` mit `GIRA_HS_URL` und `GIRA_HS_API_KEY`
- HTTP: `POST /mcp` im ProductHost, Bearer API-Key

## Tools

`list_rooms`, `list_devices`, `get_device`, `get_device_state`, `set_device_capability`, `rescan_devices`, `get_diagnostics`, `list_integrations`

Schreiboperationen brauchen `mcp:write` / `mcp` / `devices:write` / `admin` und laufen durch Runtime-Capability-Validation.

## Resources

`gira://rooms`, `gira://devices`, `gira://devices/{id}`, `gira://diagnostics`
