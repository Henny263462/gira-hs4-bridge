# Implementierungsleitfaden

Anleitung für einen späteren Coding-Agenten, der das produktive Monorepo beginnt.
Dieses Labor nicht in ein Produktionsplugin umbauen.

## Verbindungsaufbau

1. TLS 1.2 zu Port 443 (OBSERVED).
2. WebSocket-Upgrade `GET /quad/ws` mit `Authorization: Basic ...` (OBSERVED).
3. Zertifikat prüfen; Labor-TOFU/Pinning statt globalem `rejectUnauthorized=false`.
4. Auf erste QC-Nachricht Typ 93 warten.
5. Projektdateien über HTTPS laden.
6. `94||` senden.
7. Werte, Timer und Zeit sammeln, bis Typ 95.
8. Erst dann Discovery als vollständig markieren.

Details: [protocol.md](protocol.md), [discovery.md](discovery.md).

## Authentifizierung

- QC: HTTP Basic Auth am Handshake. Kein Challenge-Response auf dem HS-4.13-WSS-Pfad. OBSERVED.
- REST: einmalig Basic Auth an `POST /api/v2/clients`, danach Token. CONFIRMED.
- Legacy 90/91/92 nur als Fallback. OBSERVED auf aktuellem HS 4.13 oft unbrauchbar (`/QUAD/LOGIN` → 403).

## Benötigte Endpunkte

```text
wss://<host>:443/quad/ws
https://<host>:443/quad/client/client_project.xml?<sessionKey>
https://<host>:443/quad/client/design_<n>/client_templates.xml?<sessionKey>
https://<host>:443/quad/client/quad_plugin.xml?<sessionKey>          optional
https://<host>:443/api/v2/                                          optional, ohne Token
https://<host>:443/api/v2/clients                                   optional, Basic Auth
https://<host>:443/api/v2/uiconfig?expand=dataPointFlags,parameters,locations,trades&token=
https://<host>:443/api/v2/values/<uid>?token=
https://<host>:443/api/v2/values                                    PUT batch
https://<host>:443/api/v2/clients/<token>/callbacks                 optional
```

PDF-Abstraktion ohne `/v2` ignorieren; Beispiele und Live-Probe nutzen `/api/v2/`. CONFIRMED/OBSERVED.

## Nachrichtenformate

Siehe [protocol.md](protocol.md). Nicht als Tabelle mit unescaped `|` dokumentieren.

Schreibpfad:

```text
1|<KO>|<value>
```

Live-Event:

```text
1|<KO>|<value>|<isString>
```

`isString==0` → Double; sonst Text. OBSERVED.

Typ 13 nicht senden, solange die Sender-Feldreihenfolge UNKNOWN ist.

## Discovery und Parser

Reihenfolge in [discovery.md](discovery.md) und [project-format.md](project-format.md).

Parser-Eingang: reales QuadClient-XML, nicht `room/function/slot`.
Laborparser: `packages/mapper/src/project-parser.ts` erkennt `quadclient-schema`.
Tests nur gegen `fixtures/projects/synthetic/*`.

## KO-Zuordnung

`connect.tag` → `tag.id` → `tag.ko`. Unaufgelöste Connects behalten, nicht droppen.

## Live-Events und Schreiben

- Subscribe intern auf alle KOs der sichtbaren Geräte nach Typ 95; der HS pusht Typ 1. OBSERVED.
- Schreiben nur auf mechanisch writable Slots.
- Echo kann als Typ 1 zurückkommen. OBSERVED.

## Initialscan

Ohne Typ 95 kein „ready“. Fehlender Typ 95 nach Timeout: Scan wiederholen (`94||`), dann Reconnect. ASSUMED Retry-Policy.

## Fehler, Backoff, Reconnect

OBSERVED am offiziellen Client: ca. 3 s Reconnect, Watchdog ca. 25 s, WS-Ping plus `80||`.

Empfehlung für die Runtime (ASSUMED, an OBSERVED Werten orientiert):

- exponentielles Backoff mit Untergrenze ~3 s
- nach Reconnect neues Typ 93, Projekt nur neu laden wenn `projectID` sich ändert oder Download fehlschlägt
- Werte-Scan (`94`) nach jedem erfolgreichen Login
- HTTP 401/403 nicht mit Transport-Fallback kaschieren

## Projektänderungen und Cache

Invalidieren bei neuem `projectID`, REST `uiconfig` UID, Service-Events `uiConfigChanged` / `projectConfigChanged`.
Nach `projectConfigChanged` REST kurz `423 Locked` erwarten. CONFIRMED.

## Sicherheit

Siehe [security.md](security.md). Keine Tokens in URLs loggen, keine Plugin-DLLs laden, XML/ZIP härten.

## Empfohlene Package-Struktur

```text
packages/
  protocol/           QC-Codec, Frames, Session, Transport
  project-parser/     XML, Relationen, Sichtbarkeit
  template-catalog/   Template-Semantik und Capability-Regeln
  rest-client/        optionale IoT-REST-v2-Anreicherung
  discovery/          Merge, Deduplizierung, normalisiertes Modell
  runtime/            Read, Write, Events, Scan, Reconnect
  plugin-adapters/    nur bekannte QuadClient-Plugins
  model/              gemeinsame Typen und IDs
  fixtures/           ausschließlich synthetisch und anonymisiert
  cli/                Diagnose- und Research-Werkzeuge
```

Transport, Projektparser, Semantik, Discovery und Runtime getrennt halten.
Das Labor monorepo (`packages/protocol|mapper|model|cli`) darf so bleiben; nicht in diese Zielstruktur zwangsrefaktorieren.

## Tests und Fixtures

Erlaubt: erfundene XML/JSON ohne reale Namen, IPs, Tokens, Kamera-URLs, KO-Listen aus dem Wohnprojekt.
Verboten: Experte-Projekte, Dumps, PCAPs, `users.xml` aus Produktivdaten.

Vorhandene Tests: `vp test`.
Neue Fixtures: `fixtures/projects/synthetic/qc-client-project.xml`, `fixtures/protocol/synthetic/login-session.json`.

## CONFIRMED / OBSERVED / ASSUMED / UNKNOWN

| Aussage                                                               | Status                                     |
| --------------------------------------------------------------------- | ------------------------------------------ |
| REST-Basis `/api/v2/`                                                 | CONFIRMED                                  |
| REST-Registrierung Basic Auth + `{"client":"..."}` → Token            | CONFIRMED                                  |
| REST-Token unbegrenzt bis Deregistrierung/User-Änderung               | CONFIRMED                                  |
| REST `uiconfig` + `expand=dataPointFlags,parameters,locations,trades` | CONFIRMED                                  |
| REST GET/PUT values, auch Batch PUT `/api/v2/values`                  | CONFIRMED                                  |
| REST Callbacks nur HTTPS, Test-Event, 404 deregistriert               | CONFIRMED                                  |
| REST Fehlercodes 401/403/422/423/429 inkl. `invalidAuth`/`locked`     | CONFIRMED                                  |
| REST PDF zeigt abstrakte Pfade ohne `/v2`, Beispiele mit `/api/v2`    | CONFIRMED                                  |
| REST PDF empfiehlt, TLS-Prüfung zu überspringen                       | CONFIRMED; Connector folgt dem nicht       |
| UID in der PDF vier Zeichen, beginnend mit Buchstabe                  | CONFIRMED als PDF-Text                     |
| HS 4.13 `GET /api/v2/` → GDS-REST-API v2, Typ `GIGSRVHS04`            | OBSERVED                                   |
| `GET /api/` ohne Version → ebenfalls v2                               | OBSERVED, passend zur PDF                  |
| `GET /api/v2/uiconfig` ohne Token → 401 `invalidAuth`                 | OBSERVED                                   |
| REST-Client-Registrierung live                                        | UNKNOWN (Timeout, kein Token)              |
| GDS/REST-UI dieses Projekts hat 3 Funktionen, QC 186 Geräte           | OBSERVED                                   |
| REST-UID `a<KO>` / `f<deviceId>` in diesem Projekt                    | OBSERVED                                   |
| WSS `/quad/ws`, TLS 1.2, Basic Auth, binäre Frames                    | OBSERVED                                   |
| Offizieller Client `Encoding.Default`, Node UTF-8                     | OBSERVED                                   |
| Nicht-ASCII-Zeichensatz                                               | UNKNOWN                                    |
| Typ 1/2 Felder inkl. `isString`                                       | OBSERVED                                   |
| Typ 10/11/12/13/80/81/93/94/95 wie in protocol.md                     | OBSERVED; 13-Sendeordnung UNKNOWN          |
| Typ 99 vom offiziellen Client ignoriert                               | OBSERVED                                   |
| WS-Ping + `80                                                         |                                            | `, Watchdog ~25 s, Reconnect ~3 s | OBSERVED |
| `/quad/client/client_project.xml?<sessionKey>`                        | OBSERVED                                   |
| Reales XML-Schema rooms/devices/tags/connect                          | OBSERVED                                   |
| `1L << (userGroup-1)` plus `visibleinqc`                              | OBSERVED                                   |
| 11 unauflösbare Connects                                              | OBSERVED als Fakt, Semantik UNKNOWN        |
| Template-Semantik der gelisteten Design-4-IDs                         | OBSERVED für dieses Projekt                |
| Beliebige fremde Templates/Plugins                                    | UNKNOWN                                    |
| Android-App-Payload                                                   | nicht mehr erforderlich, solange QC reicht |
