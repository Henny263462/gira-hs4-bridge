# Public SDK

Paket: `@gira-hs/sdk`. Nicht mit `@gira-hs/integration-sdk` verwechseln.

Die SDK spricht die HTTP/WebSocket-API einer Bridge-Instanz. Das kann der
Standalone-Server oder eine Homebridge-/Home-Assistant-/ioBroker-Instanz sein,
egal ob im Server- oder Client-Modus. Den API-Key legt man unter
Developer → API keys auf der Instanz an, mit der man spricht.

```ts
import { createGiraClient, GiraApiError } from "@gira-hs/sdk";

const gira = createGiraClient({
  baseUrl: "http://bridge.local:8787",
  apiKey: process.env.GIRA_API_KEY,
});

const rooms = await gira.rooms.list();
const devices = await gira.devices.list();
const states = await gira.devices.states(); // alle Zustände in einem Aufruf
await gira.devices.setCapability(devices[0].id, "brightness", 50);

const history = await gira.activity.list({
  deviceId: devices[0].id,
  since: new Date(Date.now() - 60 * 60 * 1000),
  kinds: ["state", "command"],
});

const stop = gira.events.subscribe((event) => console.log(event), {
  onConnection: (state) => console.log("events", state), // "open" | "closed"
});

try {
  await gira.devices.setCapability("hs:device:1", "on", true);
} catch (error) {
  if (error instanceof GiraApiError && error.status === 403) {
    // Key ohne devices:write
  }
}
```

| Namensraum     | Funktionen                                                | Scope            |
| -------------- | --------------------------------------------------------- | ---------------- |
| `status`       | `get()`                                                   | –                |
| `host`         | `get()`                                                   | –                |
| `rooms`        | `list()`                                                  | rooms:read       |
| `floors`       | `list()`                                                  | rooms:read       |
| `devices`      | `list()`, `get(id)`, `getState(id)`, `states()`           | devices:read     |
|                | `setCapability(id, capability, value)`                    | devices:write    |
| `activity`     | `list({ since, until, deviceId, roomId, q, kinds, ... })` | devices:read     |
| `instance`     | `get()`, `test(target)`, `set(target)`                    | admin            |
| `integrations` | `list()`                                                  | –                |
| `diagnostics`  | `get()`                                                   | diagnostics:read |
| `events`       | `subscribe(listener, { reconnect, onConnection })`        | devices:read     |

`events.subscribe` verbindet sich nach einem Abbruch automatisch neu
(1 s, dann verdoppelt bis 30 s). Mit `{ reconnect: false }` abschaltbar.
Fehler der API werden als `GiraApiError` mit `status` und `code` geworfen.
