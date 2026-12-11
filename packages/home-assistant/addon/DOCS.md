# Gira HomeServer Bridge

The add-on runs the Gira Bridge with its web UI. Open it with **Open Web UI**.

When you create the first admin, the web UI asks for a **setup code**. You find it in
the add-on's **Log** tab.

## Modes

- **server** (default): the whole Gira Bridge server runs in the add-on: HomeServer
  connection, history, web UI, API and MCP. Sign in to the HomeServer in the web UI.
- **client**: the add-on is only a client of your standalone Gira Bridge server and
  talks to it through the API. Set `server_url` and `server_api_key`, or enter them
  in the web UI.

## Entities in Home Assistant

Install the **Gira HomeServer** integration (`custom_components/gira_hs`) and point it
at this add-on: `http://<home-assistant-ip>:8787` and an API key with the
_Home Automation_ preset.

Full documentation: https://henny263462.github.io/gira-hs4-bridge/docs/home-assistant.html

The web UI is not offered through ingress; it uses its own login.
