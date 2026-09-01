# QC-Protokoll

Primärziel: Gira HomeServer / Experte **4.13.x**.
Der produktive Connector spricht die **QuadClient-WebSocket-Schnittstelle**, nicht zwingend die Android-App.

Protokollnachrichten stehen in Codeblöcken, nicht in Markdown-Tabellen, damit `|` nicht zerbricht.

## Verbindungsaufbau

OBSERVED auf HS 4.13:

```text
wss://<host>:<port>/quad/ws
TLS 1.2
HTTP Basic Authentication im WebSocket-Handshake
Authorization: Basic base64(username:password)
```

OBSERVED: Standardport `443`. Credentials sind erst durch TLS geschützt; Basic Auth allein verschlüsselt nichts.

OBSERVED: Der HomeServer sendet QC-Datensätze als **binäre** WebSocket-Frames, ein Datensatz je Nachricht, ohne Null-Byte auf der Leitung.

OBSERVED: Der offizielle Windows-QuadClient dekodiert Payload mit `Encoding.Default`.
OBSERVED: Die vorhandene Node-Implementierung dekodiert und sendet UTF-8.
UNKNOWN: der konkrete Zeichensatz für Nicht-ASCII-Werte.
OBSERVED: ASCII-Protokollwerte funktionieren.

Legacy-TCP `/QUAD/LOGIN` mit Null-terminierten Datensätzen bleibt nur Kompatibilitätspfad. OBSERVED auf HS 4.13: `/QUAD/LOGIN` kann HTTP 403 liefern, während `/quad/ws` funktioniert.

## Keepalive und Reconnect

OBSERVED am offiziellen Client:

- WebSocket-Pings
- bei empfangenem Ping zusätzlich QC-Nachricht `80||`
- Watchdog ungefähr alle 25 Sekunden
- nach Abbruch erneuter Verbindungsversuch ungefähr alle 3 Sekunden

OBSERVED: Der offizielle Client **ignoriert Typ 99**. Typ 99 ist kein benötigtes Keepalive.

Die Labor-CLI sendet Typ 99 nur auf dem Legacy-TCP-Pfad. Das ist kein Beleg für die WSS-Richtung.

## Nachrichtentypen

Allgemeines Framing:

```text
<type>|<field>|<field>|...
```

Leere Felder erscheinen als aufeinanderfolgende Pipes.

### Typ 1 — Live-Wert / Schreiben

Empfang S→C, OBSERVED:

```text
1|<KO>|<value>|<isString>
```

- `isString == 0`: numerischer Wert, vom offiziellen Client invariant als Double.
- sonst Textwert.
- Das vierte Feld ist **kein** allgemeines Qualitätsflag.

Senden C→S, OBSERVED:

```text
1|<KO>|<value>
```

Richtung: beide. Status: OBSERVED.

### Typ 2 — Initialscan-Wert

S→C, OBSERVED:

```text
2|<KO>|<value>|<isString>
```

Feldsemantik wie Typ 1. Erscheint nach Typ 94 bis Typ 95.

### Typ 10 — Timer-Header

S→C, OBSERVED:

```text
10|<timerKey>|<active>
```

`timerKey` liegt typischerweise im Bereich `1000000xxx`. Siehe `/uhren/uhr` in `client_project.xml`.

### Typ 11 — Timer-Ereignis (Initial)

S→C, OBSERVED:

```text
11|<timerKey>|<eventId>|<binaryData>
```

`binaryData` wird vom offiziellen Client zunächst als opaker Wert behandelt.
UNKNOWN: exaktes Bit-/Datenformat.

### Typ 12 — Timer aktiv

Beide Richtungen, OBSERVED:

```text
12|<timerKey>|<active>
```

`active` ist `0` oder `1`. Clientseitig auch zum Schreiben verwendet.

### Typ 13 — Timer-Ereignisänderung

Empfang S→C, OBSERVED aus QuadClient-Verhalten:

```text
13|<operation>|<timerKey>|<eventId>|<binaryData>
```

- Operation `3`: Löschen
- andere Operationen: Upsert
- Binärformat: UNKNOWN

Senden C→S: die Feldreihenfolge **kann** abweichend sein:

```text
13|<timerKey>|<operation>|<eventId>|<data>
```

UNKNOWN, solange Empfangs- und Senderichtung nicht am selben Client eindeutig abgeglichen sind.
Keine der beiden Reihenfolgen als bestätigt dokumentieren. Der lokale QuadClient-Editor war nur ein Starter; `hs_client_net.exe` lag für einen Abgleich nicht vor.

### Typ 80 — Zeit/Ping

Beide Richtungen, OBSERVED:

```text
80||
```

Anfrage/Antwort im Zusammenhang mit Zeit bzw. Ping/Keepalive. Der offizielle Client sendet dies zusätzlich auf WebSocket-Ping.

### Typ 81 — HomeServer-Zeit

S→C, OBSERVED:

```text
81|yyyyMMddHHmmss
```

Der offizielle Client berechnet daraus eine Differenz zur lokalen Uhr.

### Typ 93 — Session

S→C, OBSERVED aus dem offiziellen QuadClient:

```text
93|<sessionKey>|<projectID>|<userGroup>|<isSystemUser>|<hasNormalPassword>|<systemPassword>|<systemID>
```

Live-Datensätze können ein weiteres Feld danach enthalten. Bedeutung dieses Extrafelds: UNKNOWN.

Die frühere Labornamen waren falsch:

- Feld 1 ist **nicht** `serverTime`, sondern `projectID`
- Feld 6 ist **nicht** zwingend eine MAC, sondern `systemID`
- das optionale Extrafeld ist **nicht** als `projectRevision` bestätigt

`sessionKey` ist ein Geheimnis und wird als Query-Parameter für `/quad/...` verwendet.

### Typ 94 — Initialscan anfordern

C→S, OBSERVED:

```text
94||
```

### Typ 95 — Initialscan abgeschlossen

S→C, OBSERVED:

```text
95
```

Erst danach ist Discovery/Initialisierung vollständig.

### Weitere beobachtete Typen

- `20|<sequenceId>|<command>` — Sequenz, OBSERVED, Semantik nicht vollständig spezifiziert
- `21|<sceneId>|<command>` — Szene, OBSERVED
- `96` — Ergebnis einer Passwortänderung, OBSERVED
- `97` — geänderte Benutzerdaten/Dateiname, OBSERVED
- `99` — vom offiziellen Client ignoriert, OBSERVED

Legacy-TCP-Login (nicht der HS-4.13-Hauptpfad):

```text
S: 100||
C: 90|<username>|
S: 91|<salt>|
C: 92|<hash>|
S: 93|...
```

Hash: OBSERVED HMAC-MD5-artige Konstruktion, siehe `packages/protocol/src/auth.ts`.

## Scanablauf

```text
S: 93|...
C: 94||
S: 2|<KO>|<value>|<isString>     (viele)
S: 10|<timerKey>|<active>        (optional, mehrere)
S: 11|<timerKey>|<eventId>|<data>
S: 81|yyyyMMddHHmmss             (beobachtet während/nach Scan)
S: 95
```

Danach Live-Events als Typ 1. Reihenfolge der Timer-/Zeitnachrichten relativ zu Typ 2: nicht als streng festgeschrieben behandeln; OBSERVED ist nur, dass sie vor oder um Typ 95 herum auftreten.

## Fehler

| Situation                                | Bedeutung                                       | Status   |
| ---------------------------------------- | ----------------------------------------------- | -------- |
| HTTP 401/403 am WSS-Upgrade              | Basic Auth oder QC-Berechtigung abgelehnt       | OBSERVED |
| HTTP 403 an `/QUAD/LOGIN`                | alter Endpunkt, nicht automatisch falscher Host | OBSERVED |
| TLS-Fehler / selbstsigniertes Zertifikat | Zertifikat nicht vertrauenswürdig               | OBSERVED |
| Login-Timeout                            | Benutzer/Passwort/Version möglich               | ASSUMED  |
| Inkompatible HS-Version                  | nicht erkannt                                   | UNKNOWN  |

## Labor-Implementierung

Die Node-Schicht bleibt ein Laborcodec. Sie darf UTF-8 weiterhin verwenden, solange ASCII-Werte funktionieren.
Sie darf Typ-93-Aliasse `serverTime` / `macAddress` / `projectRevision` nur als veraltete Namen führen.
