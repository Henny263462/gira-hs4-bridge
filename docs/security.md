# Sicherheit

Die Management-API ist kein offenes LAN-Dashboard.

- Bind-Default: `127.0.0.1`. Externes Binding (`0.0.0.0`) muss explizit gesetzt werden.
- Nach dem ersten Admin-Account sind alle Management-Endpunkte authentisiert.
- Öffentlich bleiben nur `/api/v1/auth/status`, `/login` und `/setup` (Setup nur solange kein Benutzer existiert).
- REST und WebSocket teilen dieselbe Session-Grenze.
- CORS ist in Production geschlossen. Dev darf ausschließlich `GIRA_HS_DEV_ORIGIN` erlauben, niemals `*`.
- CSRF: SameSite-Cookies, Origin-Prüfung, `X-CSRF-Token`.
- TLS zum HomeServer bleibt an. Self-Signed nur mit SHA-256-Fingerprint oder explizitem CA-PEM. Die UI kann das Peer-Zertifikat lesen (Probe), ohne es automatisch zu vertrauen. Optional: OS-Zertifikatsspeicher (`useSystemCa`). Node nutzt den Windows-Store nicht von selbst.
- Fingerprint-Pinning prüft das Peer-Zertifikat nach dem Handshake (constant-time compare) und hängt nicht von einer erfolgreichen CA-Prüfung ab.
- XML ohne DTD/ENTITY, mit Limits für Größe, Tiefe, Elemente und Attribute.
- HTTP-Bodies vom HomeServer sind begrenzt (`ProjectDownloadError` bei Überschreitung).
- ZIP-Slip ist blockiert.
- Static-File-Pfade werden gegen die Web-Root aufgelöst; Path Traversal wird abgewiesen.
- Secrets liegen in `secrets.json` (atomar, `0600`), nicht in `config.json`.
- Auth-Passwörter nur als Argon2id-Hash. Gira-Passwörter und REST-Tokens nur im SecretStore.
- Logs redaktieren Passwörter, Session-Keys, REST-Tokens und Authorization-Header.

Details zum QuadClient: [research/security.md](research/security.md).
