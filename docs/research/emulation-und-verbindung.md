# Labornotizen: Emulation und Verbindung

Die verbindliche Spezifikation steht in den kanonischen Dateien unter `docs/` (`architecture.md` bis `implementation-guide.md`).

Dieses Dokument bleibt nur als Laborhinweis für die vorhandene CLI erhalten.

- Aktueller Transport: `wss://<host>:443/quad/ws` mit Basic Auth. OBSERVED.
- Zeichensatz: Node UTF-8, offizieller Client `Encoding.Default`. Nicht-ASCII UNKNOWN. UTF-8 ist nicht bestätigt.
- Typ 99 ist kein Keepalive. Der offizielle Client ignoriert 99. OBSERVED.
- Typ 93-Felder: `sessionKey`, `projectID`, `userGroup`, … — nicht `serverTime`/`projectRevision`.
- Reales Projekt-XML ist nicht `room/function/slot`.
- `--allow-self-signed` nur im vertrauenswürdigen LAN; kein globales Disable der TLS-Prüfung.

CLI-Umgebung (keine echten Adressen in Docs):

```powershell
$env:GIRA_HS_HOST = "<host>"
$env:GIRA_HS_USERNAME = "<user>"
$env:GIRA_HS_PASSWORD = "<passwort>"
$env:GIRA_HS_ALLOW_SELF_SIGNED = "1"
node packages/cli/dist/bin.js login --profile quadclient
```
