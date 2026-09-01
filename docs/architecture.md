# Architektur

Produktives Monorepo für Gira HomeServer **4.13.x**. Der Connector spricht den QuadClient-WebSocket und die QuadClient-Projektdateien. IoT REST v2 ist optional.

```text
Gira HomeServer 4
  QC WSS + HTTPS project files (+ optional REST v2)
           │
           ▼
     Shared Core
       model → protocol → project-parser → template-catalog
                         rest-client / plugin-adapters
                                ↓
                            discovery
                                ↓
                             runtime
                       /               \
              homebridge-gira-hs     standalone server
                                         ↓
                                    SvelteKit Web
```

## Schichten

| Package                     | Aufgabe                                    |
| --------------------------- | ------------------------------------------ |
| `@gira-hs/model`            | IDs, Entitäten, Fehler, Logging            |
| `@gira-hs/protocol`         | QC-Codec, TLS, WSS, HTTPS, Fake-HomeServer |
| `@gira-hs/project-parser`   | `client_project.xml` / templates / plugins |
| `@gira-hs/template-catalog` | Semantische Template-Familien              |
| `@gira-hs/rest-client`      | optionales `/api/v2/`                      |
| `@gira-hs/plugin-adapters`  | Plugin-Inventar, keine DLLs                |
| `@gira-hs/discovery`        | Merge, Sichtbarkeit, Capabilities          |
| `@gira-hs/runtime`          | Session, Scan, State, Writes, Reconnect    |
| `@gira-hs/integration-sdk`  | Integrationskontext                        |
| `@gira-hs/api-contract`     | `/api/v1`                                  |
| `homebridge-gira-hs`        | HomeKit Dynamic Platform                   |
| `@gira-hs/server`           | Daemon                                     |
| `@gira-hs/web`              | White-Mode UI                              |

Gira-Core enthält keine Homebridge-, SvelteKit- oder Server-Logik.

## Ready-Zustand

Discovery ist erst vollständig nach Typ 95 **und** geparsten Projektdateien. Die Runtime bleibt `scanning`, bis Typ 95 eintrifft.

Research-Spezifikation: [docs/research/](research/).
