# Authentifizierung

Die Weboberfläche verwendet lokale Benutzerkonten und serverseitige Sessions. Es gibt keine Bearer-Token-Eingabe im Browser und keine Tokens in `localStorage`, `sessionStorage` oder Query-Parametern.

## First-run Setup

Beim ersten Start existiert kein Admin. Die UI zeigt `/setup`. Der erste Benutzer erhält die Rolle `admin`. Danach ist Setup gesperrt. Parallele Setup-Requests werden serialisiert.

## Sessions

`POST /api/v1/auth/login` setzt ein Session-Cookie:

- `HttpOnly`
- `SameSite=Lax`
- `Secure` bei HTTPS (oder `X-Forwarded-Proto: https` mit `GIRA_HS_TRUST_PROXY=1`)
- `Path=/`

## Endpunkte

| Methode | Pfad                           | Zugang                        |
| ------- | ------------------------------ | ----------------------------- |
| GET     | `/api/v1/auth/status`          | öffentlich                    |
| POST    | `/api/v1/auth/setup`           | öffentlich, nur ohne Benutzer |
| POST    | `/api/v1/auth/login`           | öffentlich                    |
| POST    | `/api/v1/auth/logout`          | Session                       |
| POST    | `/api/v1/auth/change-password` | Session                       |

WebSocket `/api/v1/ws`: Cookie → Session-Lookup, Origin-Prüfung, sonst Upgrade ablehnen.

## Service-Tokens

Die Auth-Schicht unterscheidet `session` und `service`. Service-Tokens / API-Keys können später im SecretStore liegen, ohne die Business-Logic umzubauen. Die Web-UI bleibt session-basiert.

## Passwort-Hash

Argon2id (`t=2`, `m=19456 KiB`, `p=1`, 32 Byte). Klartext wird nicht gespeichert.
