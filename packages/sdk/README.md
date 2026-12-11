# @gira-hs/sdk

TypeScript client for the [Gira HomeServer Bridge](https://henny263462.github.io/gira-hs4-bridge/) HTTP and WebSocket API.
Use it to read and switch Gira HomeServer 4 devices from your own Node.js software.

```sh
npm install @gira-hs/sdk
```

```ts
import { createGiraClient } from "@gira-hs/sdk";

const gira = createGiraClient({
  baseUrl: "http://bridge.local:8787",
  apiKey: process.env.GIRA_API_KEY!, // Developer → API keys in the bridge UI
});

const devices = await gira.devices.list();
await gira.devices.setCapability(devices[0].id, "on", true);

const stop = gira.events.subscribe((event) => console.log(event));
```

Works against every bridge distribution (standalone, Homebridge, Home Assistant, ioBroker),
in server and client mode. Event subscriptions reconnect automatically.

Full reference: https://henny263462.github.io/gira-hs4-bridge/docs/sdk.html

Not affiliated with or endorsed by Gira Giersiepen GmbH & Co. KG.
