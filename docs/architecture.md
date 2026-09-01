# Architektur

Produktives Monorepo für Gira HomeServer **4.13.x**. Der Connector spricht den QuadClient-WebSocket und die QuadClient-Projektdateien. IoT REST v2 ist optional.

```text
                         Gira HomeServer
                                │
                                ▼
                       Shared Gira Core
                                │
                                ▼
                     Shared Product Host
                  ┌─────────────┴─────────────┐
                  │                           │
             Management API              Web UI
             Authentication              SvelteKit
             WebSocket Events            Configuration
             Persistence                 Diagnostics
                  │
        ┌─────────┼─────────────┐
        │         │             │
        ▼         ▼             ▼
  Homebridge   Standalone    Future integrations
                              ├─ Home Assistant
                              └─ ioBroker
```

## ProductHost

`@gira-hs/product-host` ist der gemeinsame Produktbestandteil. Er enthält **keine** Homebridge-Logik.

```text
ProductHost
├─ Runtime
├─ Auth
├─ API
├─ WS
├─ Persistence
└─ Web UI
```

Host-Modi: `standalone`, `homebridge`, vorbereitet für `home-assistant` und `iobroker`.

- **Homebridge** startet denselben Product Host (eingebettete Management-UI).
- **Standalone** (`gira-hs-server`) startet denselben Product Host.
- **ioBroker** kann denselben TypeScript-Host einbetten.
- **Home Assistant** nutzt dieselbe API, dasselbe Auth-Modell, dasselbe Gerätemodell und dieselbe Web-UI.

## Schichten

| Package                     | Aufgabe                                            |
| --------------------------- | -------------------------------------------------- |
| `@gira-hs/model`            | IDs, Entitäten, Fehler, Logging                    |
| `@gira-hs/protocol`         | QC-Codec, TLS-Pinning, WSS, HTTPS, Fake-HS         |
| `@gira-hs/project-parser`   | `client_project.xml` / templates / plugins         |
| `@gira-hs/template-catalog` | Semantische Template-Familien                      |
| `@gira-hs/rest-client`      | optionales `/api/v2/` Enrichment                   |
| `@gira-hs/plugin-adapters`  | Plugin-Inventar, keine DLLs                        |
| `@gira-hs/discovery`        | Design-ID, Merge, Sichtbarkeit, Capabilities       |
| `@gira-hs/runtime`          | Session, Scan-Generation, State, Writes, Reconnect |
| `@gira-hs/product-host`     | Auth, API, WS, Stores, Web-UI                      |
| `@gira-hs/integration-sdk`  | Integrationskontext                                |
| `@gira-hs/api-contract`     | `/api/v1` DTOs und WS-Events                       |
| `homebridge-gira-hs`        | HomeKit Dynamic Platform + embedded host           |
| `@gira-hs/server`           | Dünner Standalone-Launcher                         |
| `@gira-hs/web`              | White-Mode UI                                      |

Gira-Core enthält keine Homebridge-, SvelteKit- oder Host-Logik.

## Sichtbarkeit

`project.deviceDefinitions` enthält alle definierten Geräte. `runtime.devices` / die Integrations-API exportieren nur Geräte mit mindestens einer sichtbaren Placement-Beziehung.

## Ready-Zustand

Discovery ist erst vollständig nach Typ 95 **und** geparsten Projektdateien. Die Runtime bleibt `scanning`, bis Typ 95 eintrifft oder ein Scan-Timeout in `error` übergeht.

Research-Spezifikation: [docs/research/](research/).
