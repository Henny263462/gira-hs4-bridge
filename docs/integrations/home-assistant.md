# Home Assistant — Coming Soon

Keine produktive Integration in diesem Repository. Architektur ist vorbereitet:

- **embedded**: späterer Adapter startet `GiraProductHost` mit `distribution: "home-assistant"`
- **external**: `RemoteBridgeSource` gegen Standalone `/api/v1` mit API-Key
- dieselbe Web-UI, Auth, Diagnostics und das normalisierte Gerätemodell

Bis dahin: Standalone oder Homebridge.
