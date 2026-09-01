# Architektur

Produktives Monorepo für Gira HomeServer **4.13.x**. Der Connector spricht den QuadClient-WebSocket und die QuadClient-Projektdateien. IoT REST v2 ist optional.

```text
                    Shared Gira Core
                           │
                           ▼
                       ProductHost
          ┌────────────────┼────────────────┐
          │                │                │
         API              MCP              UI
          │
          └──── SDK / RemoteBridgeSource

Embedded integrations:
Homebridge / HomeKit / HA / ioBroker
          │
          └──── EmbeddedBridgeSource
```

Distributionen:

```text
                         Gira HomeServer
                               │
                               ▼
                         Shared Core
                               │
              ┌────────────────┴────────────────┐
              │                                 │
         Product Layer                    Integration Layer
              │                                 │
      API / SDK / MCP / UI              HomeKit / Homebridge /
                                        Home Assistant / ioBroker
```

## ProductHost

`@gira-hs/product-host` ist der gemeinsame Produktbestandteil. Er enthält **keine** Homebridge- oder Home-Assistant-Interna.

```text
ProductHost
├─ Runtime
├─ Auth / Sessions
├─ REST API / WebSocket
├─ MCP HTTP
├─ Persistence
├─ Integration Registry
└─ Web UI
```

`HostDistribution` und Integrationen sind getrennt:

```ts
type HostDistribution = "standalone" | "homebridge" | "home-assistant" | "iobroker";
```

Eingebettete Integrationen werden explizit registriert, nicht aus `mode === "homebridge"` abgeleitet.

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
| `@gira-hs/product-host`     | Auth, API, WS, MCP HTTP, Stores, Web-UI            |
| `@gira-hs/integration-sdk`  | `BridgeSource`, Adapter-Kontext                    |
| `@gira-hs/sdk`              | öffentliche HTTP/WS-SDK                            |
| `@gira-hs/mcp`              | MCP Tools/Resources über BridgeSource              |
| `@gira-hs/homekit`          | Standalone HomeKit Bridge (hap-nodejs)             |
| `@gira-hs/api-contract`     | `/api/v1` DTOs und WS-Events                       |
| `homebridge-gira-hs`        | HomeKit Dynamic Platform + embedded host           |
| `@gira-hs/server`           | Standalone-Launcher inkl. HomeKit                  |
| `@gira-hs/web`              | White-Mode UI                                      |

Gira-Core enthält keine Homebridge-, SvelteKit- oder Host-Logik.

## BridgeSource

Interne Integrationen nutzen `EmbeddedBridgeSource` (kein HTTP). Externe Consumer nutzen `RemoteBridgeSource` (`/api/v1` + API-Key).

## Sichtbarkeit

`project.deviceDefinitions` enthält alle definierten Geräte. `runtime.devices` / die Integrations-API exportieren nur Geräte mit mindestens einer sichtbaren Placement-Beziehung.

## Ready-Zustand

Discovery ist erst vollständig nach Typ 95 **und** geparsten Projektdateien. Die Runtime bleibt `scanning`, bis Typ 95 eintrifft oder ein Scan-Timeout in `error` übergeht.

Research-Spezifikation: [docs/research/](research/).
