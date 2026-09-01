# Homebridge

NPM-Paket: `homebridge-gira-hs`. Dynamic Platform. **Kein** separater Standalone-Server nötig — das Plugin startet den Product Host selbst.

```json
{
  "platform": "GiraHomeServer",
  "name": "Gira HomeServer",
  "management": {
    "enabled": true,
    "bind": "127.0.0.1",
    "port": 8787
  }
}
```

Danach: `http://127.0.0.1:8787` — First-run Setup, dann HomeServer in der UI konfigurieren.

## Legacy-Migration

Falls noch `host` / `username` / `password` in der Homebridge-Config stehen, werden sie einmalig in den gemeinsamen Connection-Store übernommen. Das Passwort wird nicht geloggt.

## HomeKit

- `semanticType=light` → Lightbulb
- Dimmer → Lightbulb mit On + Brightness
- Jalousie → WindowCovering (`CurrentPosition`, `TargetPosition`, `PositionState`, optional Tilt)
- Nur Capabilities mit aufgelöstem KO
- Versteckte Geräte werden nicht exportiert
