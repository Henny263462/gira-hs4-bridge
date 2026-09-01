# Homebridge

NPM-Paket: `homebridge-gira-hs`. Dynamic Platform.

## Embedded (Default)

```json
{
  "platform": "GiraHomeServer",
  "connectionMode": "embedded",
  "management": { "enabled": true, "bind": "127.0.0.1", "port": 8787 }
}
```

Das Plugin startet den Product Host. Homebridge selbst ist die HomeKit-Bridge. UI: `http://127.0.0.1:8787`.

## External

```json
{
  "platform": "GiraHomeServer",
  "connectionMode": "external",
  "external": {
    "url": "http://192.168.1.20:8787",
    "apiKey": "gira_…"
  }
}
```

Kein ProductHost, keine eigene QC-Verbindung. Nur `RemoteBridgeSource`.

## Legacy-Migration

`host` / `username` / `password` in der Homebridge-Config werden einmalig in den gemeinsamen Store übernommen.
