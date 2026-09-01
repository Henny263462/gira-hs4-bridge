# Discovery

## Ziel

Ein vollständiger Discovery-Lauf liefert das normalisierte Modell für den angemeldeten QC-Benutzer.
Er ist erst vollständig, wenn Typ 95 empfangen wurde **und** die nötigen Projektdateien geparst sind.

## Ablauf

```text
1. WSS /quad/ws + Basic Auth
2. Typ 93 lesen (sessionKey, projectID, userGroup, ...)
3. GET /quad/client/client_project.xml?<sessionKey>
4. GET /quad/client/design_<design>/client_templates.xml?<sessionKey>
5. optional: Sprache, quad_plugin.xml, users.xml, load/* (403/404 erlauben)
6. XML parsen, Relationen auflösen
7. Sichtbarkeit anwenden
8. Geräte deduplizieren, Platzierungen erhalten
9. Fähigkeiten aus Templates + Katalog ableiten
10. Typ 94 senden, Werte bis Typ 95 sammeln
11. optional REST v2 uiconfig mergen
12. Plugins inventarisieren / bekannte Adapter
```

Design-ID: OBSERVED im QuadClient-`config.xml` als `design/@key`. Fehlt sie, `client_project.xml` `/info` und vorhandene `design_*`-Ordner prüfen. Fallback UNKNOWN, wenn mehrere Designs existieren — dann muss die Design-ID in Connections gesetzt werden, kein automatisches Raten.

## Projektdateien herunterladen

OBSERVED: HTTPS, dieselbe TLS-Konfiguration wie WSS, Session als nackter Query-Parameter ohne `session=`.

Labor-CLI probed zusätzliche historische Pfade. Nur `/quad/client/client_project.xml` ist für HS 4.13 als QuadClient-Pfad OBSERVED.

Keine privaten Projektdateien ins Git übernehmen.

## XML parsen

Siehe [project-format.md](project-format.md). Parser muss das reale Schema erkennen (`/tags/tag`, `/devices/device`, `/rooms/room`), nicht das erfundene `room/function/slot`.

## Sichtbarkeit

Für QC-Einträge, OBSERVED:

- `visibleinqc > 0`
- `(group & (1L << (userGroup - 1))) != 0`

`userGroup` aus Typ 93. Im untersuchten Projekt hatten alle Platzierungen das Bit für Gruppe 1; 7 Platzierungen waren per `visibleinqc="0"` ausgeblendet.

Menü, Räume, Plugins und Browser nutzen dieselbe Maske. OBSERVED.

## Deduplizierung und Platzierungen

OBSERVED: Dieselbe Gerätedefinition kann mehrfach platziert sein. Modell:

- kanonisches Gerät = `/devices/device/@id`
- Placement = Eintrag in `/device_groups` mit Anzeigename, Raum, Sichtbarkeit
- Raumnavigation (`roomID`, `id="0"`) ist kein Gerät

Nicht die UI-Liste 1:1 als Geräteliste verwenden.

## Fähigkeiten

1. Mechanisch aus `client_templates.xml`: gelesene Slots, geschriebene Slots, Operationen (`set`, `toggle`, `step_*`, `action_num`, Momentary über `action_down`/`action_up`, `sc_recall`/`sc_learn`).
2. Semantisch aus versioniertem Katalog: Licht, Dimmer, Jalousie, Heizung, Szene, Sensor, Taster, generischer Wert.

Unbekanntes Template: generisches Slot-/KO-Modell behalten. Keine Funktion verwerfen.

## REST-Merge

CONFIRMED: `GET /api/v2/uiconfig?expand=dataPointFlags,parameters,locations,trades&token=...`

OBSERVED im lokalen GDS-Export:

- nur 3 Funktionen, alle `de.gira.schema.functions.Switch`
- Datenpunkt-UID der Form `a<KO>` und Funktions-UID der Form `f<deviceId>`
- GDS `read`/`write` als `CO:<KO>`

Diese UID-Korrelation ist OBSERVED für dieses Projekt, nicht CONFIRMED als allgemeines Gesetz.

Regeln:

- REST reichert an, ersetzt nicht
- Match über KO/`CO:` bzw. beobachtete UID-Muster, wenn eindeutig
- nicht gematchte QC-Geräte bleiben erhalten
- nicht gematchte REST-Funktionen als zusätzliche Funktionen behalten (ASSUMED selten auf einem QC-lastigen HS)

Live-Probe HS 4.13, OBSERVED:

- `GET /api/v2/` → 200, `info=GDS-REST-API`, `version=2`, `deviceType=GIGSRVHS04`
- `GET /api/` ohne Versionssegment → ebenfalls 200 und `version=2` (PDF: fehlende Version = neueste)
- `GET /api/v2/uiconfig` ohne Token → 401 `invalidAuth`
- `POST /api/v2/clients` mit lokal vorhandenem IoT-Export-Benutzer: Timeout, kein Token empfangen. REST-Schreibpfad daher nicht live verifiziert.

## Plugins

- Standard-QC-Geräte generisch discovern
- bekannte Plugin-Klassen über Adapter
- unbekannte als `unsupported/generic plugin` behalten
- keine Vollständigkeit für Custom-Plugins behaupten
- Assemblies nicht laden

## hsvisu

OBSERVED: `/hsvisu/api/hsinfo` auf HS 4.13 erreichbar, Firmware 4.13.x.
Das ist die klassische Visualisierung, keine vollständige QC-Metadatenquelle.
Nur weiterverfolgen, wenn QC+REST eine konkrete Lücke lassen.

## Vollständigkeitsgrenzen

Frage „Können alle Geräte automatisch erkannt werden?“

OBSERVED für das untersuchte Projekt:

- Standard-QC-Geräte strukturell ja (Gerät, Placement, Template, Slot, Tag, KO)
- bekannte Templates semantisch mit Katalog plus `client_templates.xml`
- REST deckt nur einen kleinen Teil ab

UNKNOWN:

- alle Template-Versionen anderer Projekte ohne Katalogerweiterung
- benutzerdefinierte Templates
- beliebige Plugins
- 11 Connect-Sonderfälle
- Nicht-ASCII-Zeichensatz
- Timer-Binärformat 11/13

Deshalb nicht behaupten, dass universell jedes Gerät automatisch semantisch erkannt werden kann.
