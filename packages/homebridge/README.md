# homebridge-gira-hs

Brings the **Gira HomeServer 4** into Apple Home via Homebridge, and ships the
Gira Bridge web UI for devices, rooms, history, API keys and diagnostics.

```sh
npm install -g homebridge-gira-hs
```

Or search for **Gira HomeServer** in the Homebridge UI.

## Modes

- **Server** (default): the whole Gira Bridge server runs inside Homebridge
  (HomeServer connection, history, web UI, API, MCP).
- **Client**: the plugin is only a client of your standalone Gira Bridge server and
  talks to it through the API. Set `mode: "client"`, the server URL and an API key.

```json
{
  "platform": "GiraHomeServer",
  "mode": "server",
  "management": { "bind": "0.0.0.0", "port": 8787 }
}
```

Open `http://<homebridge-host>:8787`. When you create the first admin from another
device, enter the **setup code** printed in the Homebridge log.

Docs: https://henny263462.github.io/gira-hs4-bridge/docs/homebridge.html

Not affiliated with or endorsed by Gira Giersiepen GmbH & Co. KG.
