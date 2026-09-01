# Server API

Versioniertes HTTP/WebSocket-API unter `/api/v1`. OpenAPI: `packages/api-contract/openapi.yaml`. Typen: `@gira-hs/api-contract`.

## Auth

- `GET /api/v1/auth/status`
- `POST /api/v1/auth/setup`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout`
- `POST /api/v1/auth/change-password`

Nach dem ersten Admin sind alle übrigen Endpunkte session-geschützt, inklusive WebSocket.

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
- `GET /api/v1/integrations`
- `GET /api/v1/connections`
- `POST /api/v1/connections/tls-probe`
- `POST /api/v1/connections/test`
- `PUT /api/v1/connections`
- `DELETE /api/v1/connections/:id`

Fehler:

```json
{ "error": { "code": "WriteRejectedError", "message": "..." } }
```

## WebSocket `GET /api/v1/ws`

Diskriminierte Events: `connection`, `state`, `device`, `project`, `discovery`, `diagnostics`.

## Sicherheit

Standard-Bind `127.0.0.1`. Session-Cookie + CSRF + Origin. Siehe [authentication.md](authentication.md).
