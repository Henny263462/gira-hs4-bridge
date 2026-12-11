![Logo](admin/gira-hs.svg)

# ioBroker.gira-hs

Gira HomeServer 4 for ioBroker. Every device becomes a set of states under
`gira-hs.0.devices.*` with matching roles (`switch.light`, `level.dimmer`,
`level.temperature`, …). Writing a state with `ack=false` switches the device.

The adapter also hosts the Gira Bridge web UI (default port 8787), linked from the
instance tile.

## Modes

- **Server**: the whole Gira Bridge server runs inside the adapter. Connect the
  HomeServer in the web UI.
- **Client**: the adapter is only a client of your standalone Gira Bridge server and
  talks to it through the API. Enter the server URL and an API key created there.

When you create the first admin from another device, enter the **setup code** printed
in the ioBroker log.

Docs: https://henny263462.github.io/gira-hs4-bridge/docs/iobroker.html

## Changelog

### 0.1.0

- First release: devices as states, built-in web UI, server and client mode.

## License

MIT. Not affiliated with or endorsed by Gira Giersiepen GmbH & Co. KG.
