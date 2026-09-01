# Integrationen

Jede Distribution bietet dieselben Produktbestandteile:

```text
Gira Core
Management API
Authentication
Web UI
Integration Adapter
```

| Integration          | Status        | Host                             |
| -------------------- | ------------- | -------------------------------- |
| Homebridge / HomeKit | **Available** | embedded ProductHost             |
| Standalone Server    | **Available** | embedded ProductHost             |
| Web UI               | **Available** | in ProductHost                   |
| Home Assistant       | Coming Soon   | gleiche API / Auth / Geräte / UI |
| ioBroker             | Coming Soon   | wird ProductHost einbetten       |

TypeScript-Hosts (ioBroker) können `GiraProductHost` direkt starten. Andere Laufzeiten (Home Assistant / Python) sprechen denselben `/api/v1`-Vertrag.

Siehe [homebridge.md](homebridge.md), [standalone.md](standalone.md), [integrations/home-assistant.md](integrations/home-assistant.md) und [integrations/iobroker.md](integrations/iobroker.md).
