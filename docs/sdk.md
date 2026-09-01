# Public SDK

Paket: `@gira-hs/sdk`. Nicht mit `@gira-hs/integration-sdk` verwechseln.

```ts
import { createGiraClient } from "@gira-hs/sdk";

const gira = createGiraClient({
  baseUrl: "http://localhost:8787",
  apiKey: process.env.GIRA_API_KEY,
});

const rooms = await gira.rooms.list();
const devices = await gira.devices.list();
await gira.devices.setCapability(devices[0].id, "brightness", 50);
const unsubscribe = gira.events.subscribe((event) => console.log(event));
```

Namensräume: `status`, `host`, `rooms`, `devices`, `integrations`, `diagnostics`, `events`.
