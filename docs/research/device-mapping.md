# Geräte-Mapping

## Normalisiertes Modell

Empfohlene Entitäten für das spätere `packages/model`:

```text
Project
  id            QC projectID (Typ 93) bzw. REST uiconfig.uid
  rooms[]
  devices[]
  placements[]
  plugins[]
  datapoints[]

Room
  id            rooms/room/@id oder @uid
  floorId
  name
  groupMask
  visibleInQc

Device            kanonische Funktion / Gerätedefinition
  id            "hs:device:<devices/device/@id>"
  templateId
  name
  datapointIds[]
  capabilities[]
  semanticType  light | cover | thermostat | scene | switch | sensor | ... | unknown

Placement
  id            interne Laufnummer oder Group+Position
  deviceId      optional; leer bei roomID-Navigation
  roomId
  groupMask
  visibleInQc
  label

Datapoint
  id            "hs:ko:<ko>"
  ko            HomeServer-Kommunikationsobjekt
  tagId         internes Tag, falls abweichend
  slot
  readable
  writable
  isStringDefault   aus Template, nicht aus Live-Flag allein

Capability
  kind          on | brightness | position | tilt | target_temperature | scene_recall | ...
  slot
  ko
  operations    set | toggle | step | momentary | numeric | recall | learn
```

Kommunikationsobjekt-IDs sind HomeServer-KOs, keine KNX-Gruppenadressen. OBSERVED.

## Stabile IDs

- Gerät: `hs:device:<definitionId>` — OBSERVED Definition `@id` ist die stabile QC-Instanz
- KO: `hs:ko:<ko>`
- Placement: nicht die Geräte-ID wiederverwenden
- REST: `rest:fn:<uid>` / `rest:dp:<uid>` zusätzlich am selben Gerät mergen, nicht als Ersatz-ID

Labor-IDs der Form `hs:room:<room>:function:<id>` waren ein angenommenes Android-Schema und sind nicht kanonisch.

## Slot → KO

```text
connect.slot  →  connect.tag  →  tag.id  →  tag.ko
```

OBSERVED: im untersuchten Projekt `tag.id == tag.ko`.
UNKNOWN: ob das in anderen Projekten immer gilt; Mapping trotzdem über beide Felder führen.

Schreibbarkeit kommt aus Template-Aktionen, nicht allein aus der Existenz eines Connects. Ein Slot kann nur gelesen werden (`temp_ist`).

## Semantischer Template-Katalog

Zweites Standbein neben der mechanischen Template-Auswertung.
Familien-ID = Template-ID ohne Varianten-Suffix `_n`. ASSUMED, aber im untersuchten Design OBSERVED (`1-101_1` → Familie `1-101`).

### CONFIRMED (Gira-Expert-Changelogs, nicht QC-Dump)

- `1-101` Schalten plus
- `1-102` Dimmen plus
- `5-20` Dimmen ohne Wertanzeige
- `1-125` Werteingabe plus
- `1-120` ColorPicker

### OBSERVED im untersuchten Design/Projekt

Diese Zuordnung gilt zuerst nur für dieses Design/Projekt:

| Variante / Familie       | Semantik               | Typische Slots                           | Operationen                                        |
| ------------------------ | ---------------------- | ---------------------------------------- | -------------------------------------------------- |
| `0-1_3` / `0-1`          | Dimmer                 | `dim_s`, `dim_val`, `dim_d`              | toggle, set, step, numeric, momentary dim_d        |
| `0-3_1`, `0-3_2` / `0-3` | Jalousie               | `jal_lz`, `jal_kz`                       | set; `0-3_2` zusätzlich action_up/down (Momentary) |
| `0-4`                    | Heizung                | `state_*`, `temp_*`                      | set/copy je nach Variante                          |
| `0-6`                    | Türstatus, read-mostly | `door_val`                               | visuell                                            |
| `0-10_1` / `0-10`        | Szene                  | `scene_val`                              | `sc_recall`, `sc_learn`; Connect oft über `@id`    |
| `0-15_4` / `0-15`        | Binärfunktion          | `slot_bin_write`, `slot_bin_read`        | set/toggle                                         |
| `1-8_1` / `1-8`          | Sollwert               | `Basissollwert`, `temp_soll`, `temp_ist` | step, numeric, set; drei Tags ohne `/tags`-Treffer |
| `1-101_1` / `1-101`      | Schalter               | `switch`, `switch_rm`                    | toggle/set                                         |
| `1-110_1` / `1-110`      | PIN                    | `slot_pin`                               | popup_pin                                          |
| `1-117`                  | Status                 | `slot_state2`                            | read                                               |
| `1-119_1` / `1-119`      | HS-Szene               | `slot_hs_scene`                          | recall/learn; Connect über `@id`                   |
| `1-125`                  | numerischer Wert       | `slot_value`                             | numeric, abhängig von `par_modify`                 |
| `5-8`                    | Fensterstatus          | `win_status`                             | read                                               |
| `5-21`                   | visuell/strukturell    | keine Connects                           | keine Steuerung                                    |
| `5-25`                   | Taster                 | `Taster`                                 | set/momentary                                      |

`1-102` aus den Changelogs kam in diesem QC-Projekt nicht vor; Dimmer liegen hier auf `0-1_3`. OBSERVED.

## Generischer Fallback

Wenn der Katalog die Template-ID nicht kennt:

- `semanticType = unknown`
- alle Connects als Datapoints behalten
- writable/readable aus `client_templates.xml`, falls das Template dort existiert
- sonst beide Richtungen UNKNOWN, Live-Scan trotzdem auflegen
- Gerät nicht löschen

Visuelle Templates wie `5-21` dürfen als `unsupported` markiert werden, bleiben aber im Inventar.

## REST-zu-QC-Merge

CONFIRMED REST-Funktionstypen (Auszug, HS-Spalte der PDF): unter anderem Switch, KNX.Light/Dimmer, Covering/BlindWithPos, HeatingCooling, Scene, BinaryStatus, diverse Numeric/Text-Transmitter.

Merge-Regeln:

1. Primär über KO: REST-Datenpunkt-UID oder GDS `CO:<ko>` ↔ QC `tag.ko`.
2. OBSERVED in diesem Projekt: REST-UID `a2242` ↔ KO `2242`, Funktion `f794` ↔ Gerät `794`. Nicht als universell festschreiben.
3. Bei Treffer: `semanticType`, `canRead`/`canWrite`/`canEvent`, Location, Trade übernehmen oder ergänzen.
4. QC-Capabilities nicht löschen, wenn REST den Kanal nicht listet.
5. Konflikte (REST write=false, QC-Template schreibt) als Flag `restDisagrees` markieren, QC-Schreibweg nicht stillschweigend entfernen. ASSUMED Policy; produktive Runtime muss das entscheiden.

## Abdeckung des untersuchten Projekts

Automatisch strukturell erkennbar: alle 169 Geräte mit Connects plus 17 visuelle `5-21`.
Semantisch über Katalog+Templates: die oben gelisteten bekannten Varianten.
Nicht automatisch semantisch: die 11 Connect-Sonderfälle, Plugin-Instanzen, unbekannte künftige Templates.

REST reichert in diesem Projekt höchstens 3 Schaltfunktionen an.
