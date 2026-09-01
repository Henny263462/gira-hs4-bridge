# Research log

| Tag       | Bedeutung                                                                                                                  |
| --------- | -------------------------------------------------------------------------------------------------------------------------- |
| CONFIRMED | Durch offizielle Gira-Dokumentation oder eine gleichwertige Primärquelle belegt                                            |
| OBSERVED  | Im lokalen Experte-Projekt, in Captures, Logs, generierten Dateien oder im Verhalten des offiziellen QuadClient beobachtet |
| ASSUMED   | Plausible, aber noch nicht bewiesene Interpretation                                                                        |
| UNKNOWN   | Noch ungeklärt oder nicht ausreichend verifiziert                                                                          |

Kanonische Spezifikation: `docs/architecture.md`, `protocol.md`, `project-format.md`, `discovery.md`, `device-mapping.md`, `security.md`, `implementation-guide.md`.

## 2026-09-01 — Spezifikation QC + REST v2

- CONFIRMED: REST API v2 aus https://partner.gira.de/data3/Gira_IoT_REST_API_v2_DE.pdf gegengeprüft (Registrierung, Token-Lebensdauer, uiconfig/expand, read/write, Callbacks, Fehlercodes, Locked).
- OBSERVED live: `GET /api/v2/` und `GET /api/` liefern `GDS-REST-API` Version `2`, `deviceType=GIGSRVHS04`. `GET /api/v2/uiconfig` ohne Token → 401 `invalidAuth`. `POST /api/v2/clients` mit vorhandenem IoT-Export-Benutzer: Timeout, kein Token.
- OBSERVED: GDS-Export dieses Projekts enthält 3 Switch-Funktionen; QC-Projekt 186 Gerätedefinitionen. REST ist keine vollständige Discovery.
- OBSERVED: reales `client_project.xml`-Schema (rooms/devices/tags/connect) und `client_templates.xml`-Aktionen. 11 Connect-Sonderfälle bleiben UNKNOWN.
- OBSERVED: Typ 93-Felder `sessionKey|projectID|userGroup|isSystemUser|hasNormalPassword|systemPassword|systemID`. Frühere Namen `serverTime`/`projectRevision` waren falsch.
- OBSERVED: Typ 99 wird vom offiziellen Client ignoriert. Keepalive ist WS-Ping plus `80||`.
- UNKNOWN: Typ-13-Sender-Feldreihenfolge; Nicht-ASCII-Zeichensatz (`Encoding.Default` vs. UTF-8); Timer-Binärformat.

## 2026-08-31 — Project bootstrap

Ältere Einträge können veraltete Feldnamen oder UTF-8-als-bestätigt enthalten. Es gilt die Spezifikation vom 2026-09-01.

- OBSERVED (live HS 4.13): Windows-QuadClient verbindet `wss://<host>:443/quad/ws` mit TLS 1.2 und HTTP Basic Auth. Typ 93, 94, 2, 10/11, 81, 95.
- OBSERVED: `/QUAD/LOGIN` auf diesem HS HTTP 403; aktueller Pfad ist `/quad/ws`.
- OBSERVED: Legacy-Hash 90/91/92 (HMAC-MD5-artig) für den alten TCP-Pfad.
- OBSERVED: Projektabruf `/quad/client/client_project.xml?<sessionKey>`.
