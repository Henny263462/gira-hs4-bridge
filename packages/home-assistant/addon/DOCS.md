# Gira HomeServer Bridge

The add-on runs the Gira Bridge with its web UI. Open it with **Open Web UI**.

## Modes

- **server** (default): the add-on connects to the Gira HomeServer 4. Sign in to the
  HomeServer in the web UI. Other Gira Bridges (Homebridge, ioBroker) can use this
  add-on as their server.
- **client**: the add-on hosts its own web UI and login, but uses another Gira Bridge
  as server. Set `server_url` and `server_api_key`, or enter them in the web UI.

## Entities in Home Assistant

Install the **Gira HomeServer** integration (`custom_components/gira_hs`) and point it
at this add-on: `http://<home-assistant-ip>:8787` and an API key with the
_Automation_ preset.

The web UI is not offered through ingress; it uses its own login.
