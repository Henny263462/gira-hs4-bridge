# Gira HomeServer Bridge

**Website & Docs:** https://henny263462.github.io/gira-hs4-bridge/

Produktiver Connector für **Gira HomeServer / Experte 4.13.x**. Er spricht den QuadClient-WebSocket (`wss://<host>:443/quad/ws`) und die QuadClient-Projektdateien. IoT REST v2 ist optional und ersetzt QC-Geräte niemals.

Dieses Repository ist **kein** Refactor des Research-Labors. Die Spezifikation liegt unter [`docs/research/`](docs/research/).

## Status

| Integration          | Status        |
| -------------------- | ------------- |
| Standalone + HomeKit | **Available** |
| Homebridge / HomeKit | **Available** |
| Public API / SDK     | **Available** |
| MCP                  | **Available** |
| Web UI               | **Available** |
| Home Assistant       | **Available** |
| ioBroker             | **Available** |

Unterstützte HomeServer-Version: **4.13.x** (QC WSS).

## Architektur

Siehe [docs/architecture.md](docs/architecture.md). Kurz:

```text
HomeServer 4.13 → Shared Core → ProductHost (API, Auth, MCP, UI)
                   ├─ Standalone (+ HomeKit)
                   ├─ Homebridge plugin (embedded oder external)
                   ├─ @gira-hs/sdk / RemoteBridgeSource
                   └─ @gira-hs/mcp
```

## Homebridge

```json
{
  "platform": "GiraHomeServer",
  "connectionMode": "embedded",
  "management": { "enabled": true, "bind": "127.0.0.1", "port": 8787 }
}
```

UI: `http://127.0.0.1:8787`. Alte `host`/`username`/`password`-Felder werden einmalig in den Store migriert.

## Standalone

```bash
vp install
vp run --filter ./apps/server start
```

Enthält ProductHost, Web UI, REST/WS, MCP HTTP, API Keys und die Standalone-HomeKit-Bridge.

## Docker

```bash
docker compose -f docker-compose.example.yml up --build
```

## Entwicklung

```bash
vp install
vp check
vp test
vp run -r pack
vp run -r build
```

Siehe [docs/development.md](docs/development.md).

## Sicherheit

- TLS standardmäßig an, Fingerprint-Pinning unabhängig von CA-Trust
- Session-Cookies, CSRF, Origin-Prüfung
- API Keys nur als SHA-256, einmalig im Klartext
- Passwort, Authorization, QC-`sessionKey`, REST-Token werden nicht geloggt
- XML ohne DTD/Entities, ZIP-Slip-Schutz
- Server standardmäßig nur Loopback

Details: [docs/security.md](docs/security.md), [docs/authentication.md](docs/authentication.md), [docs/api-keys.md](docs/api-keys.md).

## Bekannte Einschränkungen

- Nicht-ASCII-Zeichensatz ist UNKNOWN (Node sendet UTF-8; ASCII ist OBSERVED)
- Typ-13-Senderformat ist UNKNOWN und wird nicht gesendet
- Unbekannte Templates und Connect-Sonderfälle bleiben generisch
- QuadClient-Plugins werden nicht semantisch ausgeführt
- REST-Schreibpfad auf einem echten HS 4.13 ist nicht live verifiziert
- Timer-Binärformat (Typ 11/13) ist UNKNOWN
- Home Assistant und ioBroker sind vorbereitet, aber nicht als volle Integrationen gebaut
- HomeKit-QR wird als Setup-URI ausgegeben, nicht als gerendertes QR-Bild

## Lizenz

MIT
