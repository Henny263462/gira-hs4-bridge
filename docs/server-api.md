# Server API

Versioniertes HTTP/WebSocket-API unter `/api/v1`. OpenAPI: `packages/api-contract/openapi.yaml`.

## HTTP

- `GET /api/v1/status`
- `GET /api/v1/project`
- `GET /api/v1/rooms`
- `GET /api/v1/devices`
- `GET /api/v1/devices/:id`
- `GET /api/v1/datapoints`
- `POST /api/v1/discovery/rescan`
- `PUT /api/v1/devices/:id/capabilities/:capability`
- `GET /api/v1/diagnostics`
- `GET /api/v1/connections`
- `PUT /api/v1/connections`

Fehler:

```json
{ "error": { "code": "WriteRejectedError", "message": "..." } }
```

## WebSocket `GET /api/v1/ws`

Events: `connection`, `state`, `project`, `discovery`.

## Sicherheit

Standard-Bind `127.0.0.1`. Bei Bind außerhalb von Loopback ist `GIRA_HS_ACCESS_TOKEN` Pflicht.
