# Architektur

Dieses Dokument beschreibt die Zielarchitektur eines späteren produktiven Gira-HS4-Connectors.
Das aktuelle Repository bleibt ein Labor. Es emuliert nicht die Android-App und liefert keinen produktionsreifen Plugin-Code.

## Evidenz

- **CONFIRMED**: offizielle Gira-Dokumentation, hier vor allem [Gira IoT REST API v2](https://partner.gira.de/data3/Gira_IoT_REST_API_v2_DE.pdf) (Stand 01.07.2020).
- **OBSERVED**: lokales Experte-4.13-Projekt, Captures, Logs, generierte QuadClient-Dateien, Verhalten des offiziellen Windows-QuadClient, Live-Probes gegen HS 4.13.
- **ASSUMED**: plausible, aber nicht bewiesene Interpretation.
- **UNKNOWN**: offen oder nicht ausreichend verifiziert.

## Quellenhierarchie

```text
Gira HS 4.13
  ├─ QC-WebSocket            Laufzeitkanal (Login, Scan, Events, Schreiben)
  ├─ QC-Projektdateien       primäre Discovery (Räume, Geräte, Slots, KOs)
  ├─ IoT REST v2             optionale semantische Zusatzquelle
  └─ Plugin-Dateien          nur über bekannte Adapter, sonst generisch
           │
           ▼
  normalisiertes Modell (Gerät, Placement, Datapoint, Capability)
           │
           ▼
  spätere Runtime / Homebridge / Home Assistant
```

1. **QC-WebSocket ist der Laufzeitkanal.** OBSERVED: Login, Session, Initialscan, Live-Werte und KO-Schreiben laufen über `wss://<host>:<port>/quad/ws`.
2. **QC-Projektdateien sind die primäre Discovery-Quelle.** OBSERVED: Nach Typ 93 lädt der offizielle Client XML/ZIP über `https://<host>:<port>/quad/<relative-path>?<sessionKey>`. `client_project.xml` plus `client_templates.xml` beschreiben Struktur, Slots und KO-Mapping vollständig genug für Standard-QC-Geräte des untersuchten Projekts.
3. **IoT REST v2 ist eine hochwertige, unvollständige Zusatzquelle.** CONFIRMED durch die offizielle PDF; OBSERVED im lokalen GDS-Export: 3 REST-Funktionen gegenüber 186 QC-Gerätedefinitionen. REST darf QC-Geräte nicht verdrängen.
4. **Plugins sind optional und nicht universell interpretierbar.** OBSERVED: `quad_plugin.xml` listet Klassen und Instanzen. Beliebige Custom-Plugins sind semantisch UNKNOWN.

Die Android-App muss nicht emuliert werden, sofern QC-WebSocket und die genannten HTTP-Schnittstellen die benötigten Informationen liefern. OBSERVED: Für Standard-QC-Geräte des untersuchten Projekts reicht dieser Pfad strukturell aus.

## Datenfluss

```text
connect
  → TLS 1.2 + WSS /quad/ws + HTTP Basic Auth     OBSERVED
  → Typ 93 Session                               OBSERVED
  → HTTPS GET /quad/client/client_project.xml?<sessionKey>
  → weitere Quad-Dateien (Templates, Sprache, Plugins, optional)
  → Typ 94 Initialscan anfordern
  → Typ 2 Werte, Typ 10/11 Timer, Typ 81 Zeit
  → Typ 95 Scan abgeschlossen                    OBSERVED
  → Template-Fähigkeiten ableiten
  → optionales REST-uiconfig-Merge
  → normalisiertes Modell cachen
  → Live: Typ 1 Events, Schreiben via Typ 1
```

Discovery gilt erst nach Typ 95 als vollständig. OBSERVED: Der offizielle Client wertet den Initialscan erst danach als beendet.

## Verantwortlichkeiten

| Schicht          | Aufgabe                                  | Nicht zuständig für         |
| ---------------- | ---------------------------------------- | --------------------------- |
| Transport        | TLS, WSS, Basic Auth, Frames, Reconnect  | Semantik von Geräten        |
| Protocol/Session | Typ 93/94/95, Werte, Timer-Rohdaten      | XML-Parsing                 |
| Project parser   | XML, Relationen, Sichtbarkeit            | Fachliche Gerätetypen       |
| Template catalog | Slot-Fähigkeiten und semantische Klassen | Live-Werte                  |
| REST client      | optionales uiconfig/values/callbacks     | vollständige Discovery      |
| Discovery/merge  | Deduplizierung, IDs, REST-Anreicherung   | Plugin-Assemblies ausführen |
| Runtime          | Read/Write/Events, Scan, Cache           | UI                          |
| Plugin adapters  | nur bekannte Plugin-Klassen              | beliebige Custom-Plugins    |

## Cache und Projektwechsel

OBSERVED: Typ 93 enthält ein `projectID`-Feld. ASSUMED: ändert sich dieses Feld nach einem Experte-Download, ist das QC-Projekt neu zu laden.

CONFIRMED (REST PDF): Service-Event `uiConfigChanged` bzw. `projectConfigChanged` signalisiert Konfigurationswechsel. Nach `projectConfigChanged` ist der REST-Server kurz gesperrt (`423 Locked`).

Empfohlenes Cache-Verhalten für die spätere Runtime:

1. Session-Key und REST-Token niemals persistieren ohne Secret-Store.
2. Geparste Projektdateien und das normalisierte Modell dürfen lokal gecacht werden.
3. Invalidierung bei neuem QC-`projectID`, REST-`uiconfig` UID-Wechsel, `uiConfigChanged`/`projectConfigChanged`, fehlgeschlagenem Scan oder Reconnect nach Typ 93.
4. Nach Invalidierung: Projektdateien erneut laden, Typ 94 senden, auf Typ 95 warten.

## Grenzen

OBSERVED: Alle Standard-QC-Geräte des untersuchten Projekts sind als Gerät, Placement, Template, Slot, Tag und KO erfassbar.

Nicht behaupten:

- universelle semantische Erkennung aller Template-Versionen fremder Projekte
- Semantik beliebiger benutzerdefinierter Templates
- Semantik beliebiger Plugins
- REST als vollständigen Ersatz für QC
