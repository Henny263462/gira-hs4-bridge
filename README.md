# Gira HomeServer Bridge

Produktiver Connector für **Gira HomeServer / Experte 4.13.x**. Er spricht den QuadClient-WebSocket (`wss://<host>:443/quad/ws`) und die QuadClient-Projektdateien. IoT REST v2 ist optional und ersetzt QC-Geräte niemals.

Dieses Repository ist **kein** Refactor des Research-Labors. Die Spezifikation liegt unter [`docs/research/`](docs/research/).

## Status

| Integration          | Status        |
| -------------------- | ------------- |
| Homebridge / HomeKit | **Available** |
| Standalone Server    | **Available** |
| Web UI               | **Available** |
| Home Assistant       | Coming Soon   |
| ioBroker             | Coming Soon   |

Unterstützte HomeServer-Version: **4.13.x** (QC WSS). Ältere `/QUAD/LOGIN`-Pfade sind kein Hauptpfad.

## Architektur

Siehe [docs/architecture.md](docs/architecture.md). Kurz:

```text
HomeServer 4.13  →  Shared Core (protocol, parser, discovery, runtime)
                      ├─ Homebridge plugin (homebridge-gira-hs)
                      └─ Standalone server → REST/WS /api/v1 → SvelteKit UI
```

## Homebridge

NPM-Paket: `homebridge-gira-hs`. Dynamic Platform, **kein** Server nötig.

```json
{
  "platform": "GiraHomeServer",
  "name": "Gira HomeServer",
  "host": "192.168.1.10",
  "port": 443,
  "username": "qc-user",
  "password": "…",
  "tls": { "fingerprint": "sha256hex…" }
}
```

Accessories nur bei vorhandenen Capabilities: Light/Dimmer, Switch, Cover/Blind, Temperature Sensor, Thermostat, Contact/Binary. Unbekannte Templates werden nicht nach HomeKit gemappt.

## Server

```bash
vp install
vp run --filter ./apps/server start
```

Nach dem Build:

```bash
GIRA_HS_BIND=127.0.0.1 GIRA_HS_HTTP_PORT=8787 node apps/server/dist/index.mjs
```

Web UI (Produktion): derselbe Prozess liefert die gebaute SvelteKit-Oberfläche. Dev: Server `:8787`, Web `:5173`.

## Docker

```bash
docker compose -f docker-compose.example.yml up --build
```

Daten liegen im Volume. Default in der Image-Runtime ist Loopback; das Compose-Beispiel bindet `0.0.0.0` **nur** zusammen mit `GIRA_HS_ACCESS_TOKEN`.

## Entwicklung

```bash
vp install
vp check
vp test
vp run -r --filter "./packages/*" pack
vp run -r build
```

Siehe [docs/development.md](docs/development.md).

## Sicherheit

- TLS standardmäßig an, keine globale Deaktivierung
- Self-Signed nur mit Fingerprint/CA
- Basic Auth nur innerhalb TLS
- Passwort, Authorization, QC-`sessionKey`, REST-Token werden nicht geloggt
- XML ohne DTD/Entities, ZIP-Slip-Schutz
- keine Gira Plugin-DLLs
- Server standardmäßig nur Loopback

Details: [docs/research/security.md](docs/research/security.md).

## Bekannte Einschränkungen

- Nicht-ASCII-Zeichensatz ist UNKNOWN (Node sendet UTF-8; ASCII ist OBSERVED)
- Typ-13-Senderformat ist UNKNOWN und wird nicht gesendet
- Unbekannte Templates und Connect-Sonderfälle bleiben generisch
- QuadClient-Plugins werden nicht semantisch ausgeführt
- REST ist unvollständig und optional
- Timer-Binärformat (Typ 11/13) ist UNKNOWN

## Lizenz

MIT
