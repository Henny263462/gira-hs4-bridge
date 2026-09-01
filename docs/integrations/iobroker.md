# ioBroker — Coming Soon

Kein Adapter in diesem Repository. Architektur ist vorbereitet:

- **embedded**: TypeScript-Adapter startet `GiraProductHost` mit `distribution: "iobroker"`
- **external**: `RemoteBridgeSource` + API-Key gegen einen bestehenden ProductHost
- Objects/States aus dem normalisierten Modell, Writes nur auf writable Capabilities

Bis dahin: Standalone oder Homebridge.
