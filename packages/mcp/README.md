# @gira-hs/mcp

[Model Context Protocol](https://modelcontextprotocol.io) server for the
[Gira HomeServer Bridge](https://henny263462.github.io/gira-hs4-bridge/). It lets AI
assistants such as Claude or Cursor list rooms and devices and switch them through a
scoped bridge API key.

```json
{
  "mcpServers": {
    "gira": {
      "command": "npx",
      "args": ["-y", "@gira-hs/mcp"],
      "env": {
        "GIRA_HS_URL": "http://bridge.local:8787",
        "GIRA_HS_API_KEY": "gira_…"
      }
    }
  }
}
```

Create the key in the bridge UI under **Developer → API keys** with the **MCP** preset.
A bridge in server mode also serves MCP over HTTP at `/mcp` with the same key as a
Bearer token.

Tools: `list_rooms`, `list_devices`, `get_device`, `get_device_state`,
`set_device_capability`, `rescan_devices`, `get_diagnostics`, `list_integrations`.

Docs: https://henny263462.github.io/gira-hs4-bridge/docs/sdk.html#mcp

Not affiliated with or endorsed by Gira Giersiepen GmbH & Co. KG.
