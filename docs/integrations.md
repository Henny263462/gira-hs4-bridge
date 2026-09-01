# Integrationen

ProductHost führt eine Registry. Eingebettete Integrationen werden beim Start explizit übergeben.

## Homebridge embedded

```json
{
  "distribution": "homebridge",
  "integrations": [{ "id": "homebridge", "connection": "embedded", "status": "active" }]
}
```

Homebridge ist die HomeKit-Bridge. ProductHost startet kein zusätzliches HomeKit.

## Standalone

```json
{
  "distribution": "standalone",
  "integrations": [{ "id": "homekit", "connection": "embedded", "status": "active" }]
}
```

Homebridge kann denselben Host später per API-Key (`connectionMode=external`) nutzen.

## Home Assistant / ioBroker

Noch keine vollständigen Integrationen. Geplante Modi:

- **embedded**: ProductHost im Adapter-Prozess
- **external**: `RemoteBridgeSource` gegen `/api/v1` mit API-Key

Siehe [integrations/home-assistant.md](integrations/home-assistant.md) und [integrations/iobroker.md](integrations/iobroker.md).
