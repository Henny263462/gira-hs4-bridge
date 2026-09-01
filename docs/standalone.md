# Standalone

Standalone ist first-class. Kein Homebridge, kein Home Assistant, kein ioBroker nötig.

```text
gira-hs-server
├─ Gira Runtime
├─ ProductHost
├─ Web UI / Auth
├─ REST + WebSocket API
├─ MCP HTTP
├─ API Keys
└─ HomeKit Bridge
```

```bash
vp run --filter ./apps/server start
```

Daten: `GIRA_HS_DATA_DIR`. Bind default `127.0.0.1:8787`.

HomeKit kann in der UI unter Integrations konfiguriert werden (Name, PIN, Port, Advertiser). `GIRA_HS_HOMEKIT=0` unterdrückt das Publishen.
