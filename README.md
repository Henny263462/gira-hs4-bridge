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
HomeServer 4.13  →  Shared Core → Product Host (API, Auth, WS, UI)
                      ├─ Homebridge plugin (embeds ProductHost)
                      └─ gira-hs-server (embeds ProductHost)
```

## Homebridge

NPM-Paket: `homebridge-gira-hs`. Dynamic Platform mit eingebettetem Management-Server.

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

UI: `http://127.0.0.1:8787`. Alte `host`/`username`/`password`-Felder werden einmalig in den Store migriert.

## Server

```bash
vp install
vp run --filter ./apps/server start
```

Nach dem Build:

```bash
GIRA_HS_BIND=127.0.0.1 GIRA_HS_HTTP_PORT=8787 node apps/server/dist/index.mjs
```

Web UI (Produktion): derselbe Prozess. Dev: Server `:8787`, Web `:5173` mit `GIRA_HS_DEV_ORIGIN`.

## Docker

```bash
docker compose -f docker-compose.example.yml up --build
```

Daten liegen im Volume. Default im Image ist Loopback; Compose bindet `0.0.0.0` und erwartet First-run Setup.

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
- Self-Signed nur mit Fingerprint/CA
- Session-Cookies, CSRF, Origin-Prüfung, kein globales CORS
- Passwort, Authorization, QC-`sessionKey`, REST-Token werden nicht geloggt
- XML ohne DTD/Entities, ZIP-Slip-Schutz, HTTP-Größenlimits
- keine Gira Plugin-DLLs
- Server standardmäßig nur Loopback

Details: [docs/security.md](docs/security.md), [docs/authentication.md](docs/authentication.md).

## Bekannte Einschränkungen

- Nicht-ASCII-Zeichensatz ist UNKNOWN (Node sendet UTF-8; ASCII ist OBSERVED)
- Typ-13-Senderformat ist UNKNOWN und wird nicht gesendet
- Unbekannte Templates und Connect-Sonderfälle bleiben generisch
- QuadClient-Plugins werden nicht semantisch ausgeführt
- REST-Schreibpfad auf einem echten HS 4.13 ist nicht live verifiziert
- Timer-Binärformat (Typ 11/13) ist UNKNOWN

## Lizenz

MIT
