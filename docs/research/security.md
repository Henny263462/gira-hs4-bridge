# Sicherheit

## TLS

OBSERVED: HS 4.13 spricht QC und REST über TLS 1.2. Zertifikate sind häufig selbstsigniert.

Die offizielle REST-PDF (CONFIRMED) schreibt, die Zertifikatsprüfung zu überspringen, weil der Server kein öffentlich vertrauenswürdiges Zertifikat liefern kann.

Für den Connector gilt trotzdem:

- Zertifikatsprüfung niemals global deaktivieren
- selbstsignierte Laborzertifikate nur über explizites Trust-on-first-use oder Pinning
- `--allow-self-signed` ist ein Labor-Schalter, kein TOFU und kein Pinning
- SNI nicht auf IP-Adressen setzen (RFC 6066; OBSERVED Node DEP0123)

## Secrets

Als Geheimnisse behandeln:

- Benutzername und Passwort
- HTTP-Basic-Header
- QC-`sessionKey`
- REST-Token
- Typ-92-Hashes
- Typ-93-`systemPassword`, falls nicht leer

CONFIRMED (REST PDF): Nachfolgende REST-Aufrufe tragen den Token als Query-Parameter. URLs mit Token niemals loggen, nicht in Issues, Dumps für Git oder Crash-Reports.

Redacted Logging: Session, Token, Passwort, Authorization, Typ 90/92/93-sensible Felder kürzen.

## Token-Lebenszyklus

### QC-Session

OBSERVED: `sessionKey` entsteht bei Typ 93 und autorisiert `/quad/...`-Downloads.
UNKNOWN: serverseitige Idle-Timeouts der QC-Session.
Nach Reconnect immer neues Typ 93 abwarten, alte Session nicht wiederverwenden.

### REST-Token

CONFIRMED (PDF):

- Registrierung `POST /api/v2/clients` mit Basic Auth und Body `{"client":"<URN>"}`
- Token: 32 alphanumerische Zeichen
- zeitlich nicht begrenzt, bis Client deregistriert, Benutzer gelöscht oder Benutzername geändert wird
- Passwortänderung invalidiert den Token **nicht**
- gleiche Username+Client-ID ohne Deregistrierung liefert denselben Token
- mehrere Clients parallel möglich

Live: Verfügbarkeitsprüfung ohne Token funktioniert. Registrierung mit vorhandenem IoT-Export-Benutzer lieferte Timeout. Kein Token wurde gespeichert oder protokolliert.

## Least Privilege

- eigenen HS-Benutzer nur mit QC- und ggf. IoT-Recht
- IoT-Export nur für Funktionen, die REST wirklich anreichern sollen
- keine Admin-/Systembenutzer im Connector
- Schreibvalidierung gegen das Discovery-Modell: nur KOs schreiben, die ein writable Slot des Geräts sind
- keine Blind-Writes auf unaufgelöste Connect-Sonderfälle

## Callbacks

CONFIRMED: Callback-URLs müssen HTTPS verwenden, sonst `422`.
CONFIRMED: `testCallbacks=true` erwartet 200 vom Callback-Server.
CONFIRMED: 404 vom Callback-Server deregistriert den Client implizit.

Der Connector darf keinen offenen HTTP-Callback-Endpunkt anbieten.

## Untrusted XML / ZIP / Plugins

Projektdateien, Icon-ZIPs und Plugin-XMLs kommen vom HomeServer, sind aber trotzdem untrusted input:

- XML ohne externe Entities / DTD
- ZIP-Grenzen (Größe, Pfad-Traversal)
- keine Ausführung von `assembly="*_client.dll"`
- Kamera-URLs aus Plugin-Projekten nicht loggen und nicht in Fixtures schreiben

## Labor-Dumps

`dumps/` ist gitignored. Dumps können Sessions, Hosts und KO-Listen enthalten.
Niemals committen. Nach versehentlicher Offenlegung Passwort ändern und Sessions beenden.
