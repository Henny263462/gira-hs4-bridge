# QuadClient-Projektformat

Primärdatei nach Typ 93:

```text
GET https://<host>:<port>/quad/client/client_project.xml?<sessionKey>
```

OBSERVED live auf HS 4.13. Die Session steht im Query-String und darf nicht geloggt werden.

Weitere vom offiziellen Client geladene Pfade, OBSERVED:

```text
/quad/client/client_language.xml?<sessionKey>
/quad/client/project_language.xml?<sessionKey>
/quad/client/design_<design>/client_design.xml?<sessionKey>
/quad/client/design_<design>/client_templates.xml?<sessionKey>
/quad/client/design_<design>/client_icons.zip?<sessionKey>
/quad/client/client_project.xml?<sessionKey>
/quad/client/quad_plugin.xml?<sessionKey>
/quad/client/users.xml?<sessionKey>
/quad/load/favorites/usergroup_<n>.xml?<sessionKey>
/quad/load/settings/usergroup_<n>.xml?<sessionKey>
/quad/load/urls/usergroup_<n>.xml?<sessionKey>
/quad/load/registeredsettings/usergroup_<n>.xml?<sessionKey>
```

Einige Sprach-, Benutzergruppen- oder Zusatzdateien sind optional und können 403 oder 404 liefern. OBSERVED.

Das untersuchte lokale Experte-Projekt verwendet Design `4`. Andere Designs können andere Template-XML-Dateien haben. Zahlen unten gelten nur für dieses eine Projekt.

## Wurzel

OBSERVED: Wurzelelement `project` ohne die früher angenommene Android-Struktur `room/function/slot`.

Die synthetische Datei `fixtures/projects/synthetic/android-sample.xml` ist **erfunden** und entspricht nicht dem realen QuadClient-Schema.
Die synthetische Datei `fixtures/projects/synthetic/qc-client-project.xml` spiegelt das OBSERVED Schema anonymisiert.

## XML-Bereiche

### `/header`

OBSERVED: `temp_in/@tag`, `temp_out/@tag`. `temp_out/@tag="0"` ist ein Sonderwert, kein Eintrag in `/tags`.

### `/users` und `/usergroups`

OBSERVED: `user/@id`, `user/@group`, `user/@name`.
Namen aus realen Projekten nicht in Docs oder Fixtures übernehmen.

### `/menu`

OBSERVED: `mnu_item` mit `group`, `visibleinqc`, Kindknoten `state/@tag` und `cmd`.
`cmd/@type` verweist unter anderem auf Räume (`room`) oder Gerätegruppen (`device_group`) oder direkt auf ein Tag (`tag`, `op`, `value`).

Menu-KOs sind zusätzliche Discovery-Ziele, keine Ersatzquelle für Geräte.

### `/rooms`

OBSERVED:

- `floor`: `uid`, `parent`, `txt`, `group`, `visible`, `visibleinqc`, `visibleiniphone`, `visibleinandroid`
- `room`: zusätzlich `id`, `device_group`

Raum → Gruppe über `room/@device_group`.

### `/uhren`

OBSERVED: `uhr/@id` und `uhr/@key`, Werte im Bereich `1000000xxx`. Das sind Timer-Keys für Typ 10–13, keine KOs.

### `/tags`

OBSERVED:

```text
<tag id="<internalTag>" ko="<homeserverKO>" />
```

Im untersuchten Projekt gilt für alle 223 Tags: `id == ko`. Das ist OBSERVED, nicht allgemein CONFIRMED.

Zentrale Relation:

```text
Gerät/Funktion → connect.slot → connect.tag → tags/tag.id → tags/tag.ko → QC-Wert 1/2
```

### `/device_groups`

OBSERVED: Gruppe `id` entspricht oft der Raum-`device_group`.
Platzierungen:

- `device/@id` referenziert im untersuchten Projekt die Gerätedefinition, außer bei Raumnavigation
- `device/@pid` ist vorhanden; Bedeutung UNKNOWN (möglicherweise Vorgänger in der Liste)
- `device/@text` Anzeigename der Platzierung
- `device/@group` 64-Bit-Benutzergruppenmaske
- `device/@visibleinqc` u. a.
- `device/@roomID` plus `id="0"`: Raumnavigation, keine Gerätedefinition

### `/devices`

OBSERVED Gerätedefinition:

- `@id`, `@txt` (Pfad mit Backslash), `@symbol`, `@template`, optional `@uhr`
- Kind `connect`: `@slot` plus `@tag` oder in Sonderfällen `@id`
- Kind `set`: `@parameter`, `@value`, optional `@type`

`client_project.xml` enthält Instanzen und Verbindungen, aber allein keine robuste fachliche Klassifikation. Dafür ist `client_templates.xml` nötig.

### `/info`

OBSERVED: verwendete Template-Familien und Plugin-Klassen mit Versionsstrings.

### `/browsers`, `/mytouches`, `/terminals`

OBSERVED vorhanden. Für KO-Discovery nicht primär.

## Relationen

```text
rooms/floor.uid            ← rooms/room.parent
rooms/room.device_group    → device_groups/device_group.id
device_groups/.../device.id → devices/device.id     (Funktion; nicht bei roomID)
devices/device.connect.tag → tags/tag.id → tags/tag.ko
devices/device.template    → client_templates.xml / template/@id
devices/device.uhr         → uhren/uhr.key
```

## Sichtbarkeit und Gruppenmaske

OBSERVED am offiziellen Client:

```text
bit = 1L << (userGroup - 1)
sichtbar, wenn visibleinqc > 0 und (group & bit) != 0
```

`userGroup` kommt aus Typ 93. `group` ist eine 64-Bit-Maske.

## Größenordnung des untersuchten Projekts

OBSERVED, nicht übertragbar:

- 7 Etagen
- 25 Räume
- 42 Gerätegruppen
- 359 UI-Platzierungen
- 186 Gerätedefinitionen
- 361 Connect-Einträge
- 223 Tags/KOs
- 15 Template-Familien in `/info/template`
- 16–17 Template-Varianten auf Gerätedefinitionen (`0-3_1` und `0-3_2` zählen getrennt)
- 4 Plugin-Klassen, 5 Instanzen
- 140 Timer (`/uhren`)
- 29 Menüeinträge
- 7 Platzierungen mit `visibleinqc="0"`
- alle 359 Platzierungen enthalten das Bit für Benutzergruppe 1

Davon:

- 300 Platzierungen referenzieren eine Gerätedefinition
- 59 Platzierungen sind Raumnavigation über `roomID`
- 169 Gerätedefinitionen haben Connects
- 17 Gerätedefinitionen ohne Connect: Template `5-21` (visuell/strukturell)

## Connect-Sonderfälle

OBSERVED 11 von 361 Connects sind nicht über `connect.tag` → `/tags/tag.id` auflösbar:

1. Acht Connects verwenden `@id` statt `@tag`:
   - sieben `slot="scene_val"` auf Template `0-10_1`
   - eines `slot="slot_hs_scene"` auf Template `1-119_1`
2. Drei Connects haben numerische `@tag`-Werte, die nicht in `/tags` vorkommen, alle auf Template `1-8_1` an den Slots `Basissollwert`, `temp_soll`, `temp_ist`.

Diese Fälle nicht erraten. Status: UNKNOWN.
Leere `tag=""`-Attribute wurden in der erneuten Zählung nicht gefunden; frühere Beschreibung „leere Tags“ bezog sich auf fehlendes `tag` zugunsten von `id`.

350 von 361 Connects lösen direkt auf. OBSERVED.

## Templates (`client_templates.xml`)

OBSERVED für jedes `template/@id`:

- `panel` / `popup`
- `action_down` / `action_up` mit `type` `set`, `toggle`, `step_up`, `step_down`, `popup`, `close`, `sc_recall`, `sc_learn`, `copy`, …
- `action_num` numerische Eingabe
- `slide`
- lesende Bindungen über `value_slot`, `case_slot`, `visible/@slot`

Geschriebene Slots dieses Designs (OBSERVED): unter anderem `dim_s`, `dim_val`, `dim_d`, `jal_lz`, `jal_kz`, `switch`, `slot_bin_write`, `scene_val`, `slot_hs_scene`, `Basissollwert`, `slot_value`, `Taster`, `slot_pin`.
Zusätzlich gelesen, nicht geschrieben: unter anderem `temp_ist`.

Fähigkeiten zweistufig:

1. mechanisch aus Aktionen und Slots
2. semantisch aus einem versionierten Template-Katalog

Unbekannte Templates behalten das generische Slot-/KO-Modell.

## Plugins

OBSERVED `quad_plugin.xml`:

- `plugin_class`: `class`, `assembly`, Design, Icons, Sprache
- `plugin_instance`: `class`, `group`, `visibleinqc`, `project`, `userdef`

Bekannte Klassen dieses Projekts (nur Klassennamen, keine privaten Titel):

- `hs_client_camera.QuadCamera`
- `hs_client_quad_diagramm.CQuadDiagramm`
- `hs_client_quad_camarchiv.CQuadCamArch`
- `hs_client_quad_weather.CQuadWeatherStation`

Plugin-Projektdateien können Kamera-URLs enthalten. Diese nicht in Docs, Logs oder Fixtures übernehmen.
Plugin-Assemblies im Connector **nicht** ausführen.

## Parserreihenfolge

1. `client_project.xml` laden
2. `/tags` indexieren (`id` → `ko`)
3. `/rooms` Etagen und Räume
4. `/devices` Definitionen, Connects, Parameter
5. Connects über Tags zu KOs auflösen; Sonderfälle als unaufgelöst behalten
6. `/device_groups` Platzierungen; Definitionen deduplizieren; Platzierungen separat halten
7. Sichtbarkeit `visibleinqc` und Gruppenmaske anwenden
8. `/menu`, `/header`, `/uhren` als Zusatzreferenzen
9. `client_templates.xml` für Slot-Fähigkeiten
10. `quad_plugin.xml` als Plugin-Inventar, nicht als QC-Geräteersatz
