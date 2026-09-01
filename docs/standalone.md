# Standalone

Standalone ist first-class, kein Debug-Tool.

```bash
gira-hs-server
```

Use Cases: kein Homebridge, kein Home Assistant, kein ioBroker — nur Gira Bridge plus Web-UI/API.

`apps/server` ist ein dünner Launcher:

```text
apps/server → GiraProductHost.start()
```

Derselbe Management-Stack wie im Homebridge-Plugin: Auth, API, WebSocket, Persistence, Web-UI.
