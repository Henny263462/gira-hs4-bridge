# Distributionen

Es gibt vier Hauptdistributionen. Alle teilen Gira Core, Discovery, Runtime, State, Commands, Auth, Web UI, API-Vertrag, SDK und MCP.

| Distribution   | Launcher             | Zielplattform             | HomeKit aus ProductHost |
| -------------- | -------------------- | ------------------------- | ----------------------- |
| Standalone     | `gira-hs-server`     | API / UI / HomeKit Bridge | ja                      |
| Homebridge     | `homebridge-gira-hs` | Homebridge → HomeKit      | nein                    |
| Home Assistant | geplant              | Home Assistant            | nein                    |
| ioBroker       | geplant              | ioBroker                  | nein                    |

Standalone ist selbst keine Integration. HomeKit, Homebridge, Home Assistant und ioBroker sind Integrationen.

Siehe [standalone.md](standalone.md), [homebridge.md](homebridge.md), [homekit.md](homekit.md), [integrations.md](integrations.md).
