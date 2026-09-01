# Öffentliche API

Versioniertes HTTP/WebSocket unter `/api/v1`. OpenAPI: `GET /api/v1/openapi.json`. Typen: `@gira-hs/api-contract`.

Consumer sprechen das normalisierte Modell (`deviceId`, `capability`, `value`). Keine QuadClient-Frames.

## Auth

Web-UI: Session-Cookie + CSRF. Maschinen: `Authorization: Bearer gira_…`.

## Endpunkte

- `GET /api/v1/status`
- `GET /api/v1/host`
- `GET /api/v1/integrations`
- `GET /api/v1/floors`
- `GET /api/v1/rooms`
- `GET /api/v1/devices`
- `GET /api/v1/devices/:id`
- `GET /api/v1/devices/:id/state`
- `GET /api/v1/datapoints`
- `PUT /api/v1/devices/:id/capabilities/:capability`
- `POST /api/v1/discovery/rescan`
- `GET /api/v1/diagnostics`
- `GET|POST /api/v1/api-keys`
- `PATCH|DELETE /api/v1/api-keys/:id`
- `GET /api/v1/ws`

Schreibbeispiel:

```http
PUT /api/v1/devices/hs:device:42/capabilities/brightness
{"value":50}
```
