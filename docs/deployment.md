# Deployment

## Standalone

```bash
gira-hs-server
```

Umgebungsvariablen:

| Variable              | Default     | Bedeutung                                           |
| --------------------- | ----------- | --------------------------------------------------- |
| `GIRA_HS_BIND`        | `127.0.0.1` | Listen-Adresse                                      |
| `GIRA_HS_HTTP_PORT`   | `8787`      | HTTP-Port                                           |
| `GIRA_HS_DATA_DIR`    | `./data`    | Config, Auth, Secrets, Sessions                     |
| `GIRA_HS_WEB_DIR`     | Auto        | Gebaute SvelteKit-UI                                |
| `GIRA_HS_DEV_ORIGIN`  | —           | Erlaubte Vite-Origin, z. B. `http://localhost:5173` |
| `GIRA_HS_TRUST_PROXY` | —           | `1` hinter einem vertrauenswürdigen Reverse-Proxy   |

Remote-Nutzung: explizit `0.0.0.0` plus Login, plus HTTPS (eingebaut oder Reverse-Proxy). Auth wird nicht stillschweigend deaktiviert.

## Docker

```bash
docker compose -f docker-compose.example.yml up --build
```

Das Image bindet intern standardmäßig Loopback. Compose muss `GIRA_HS_BIND=0.0.0.0` setzen, damit Port-Mapping funktioniert. Danach First-run Setup im Browser.

## Homebridge

Das Plugin startet den Product Host selbst. UI: `http://127.0.0.1:8787` (konfigurierbar unter `management`).
