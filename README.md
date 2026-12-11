<p align="center">
  <img src="apps/website/src/assets/favicon.svg" width="64" height="64" alt="" />
</p>

<h1 align="center">Gira Bridge</h1>

<p align="center">
  Open-source bridge for the <b>Gira HomeServer 4</b>: Apple Home, Homebridge, Home Assistant and ioBroker,<br />
  with its own web UI, REST/WebSocket API, TypeScript SDK and MCP server.
</p>

<p align="center">
  <a href="https://henny263462.github.io/gira-hs4-bridge/"><b>Website & docs</b></a> ·
  <a href="https://henny263462.github.io/gira-hs4-bridge/docs/index.html">Getting started</a> ·
  <a href="https://henny263462.github.io/gira-hs4-bridge/docs/sdk.html">API & SDK</a> ·
  <a href="https://github.com/Henny263462/gira-hs4-bridge/issues">Issues</a>
</p>

<p align="center">
  <a href="https://github.com/Henny263462/gira-hs4-bridge/actions/workflows/ci.yml"><img src="https://github.com/Henny263462/gira-hs4-bridge/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <img src="https://img.shields.io/badge/license-MIT-black" alt="MIT license" />
  <img src="https://img.shields.io/badge/HomeServer-4.13.x-black" alt="HomeServer 4.13.x" />
</p>

---

The bridge talks to the HomeServer like the Gira QuadClient app does: over the
QuadClient WebSocket (`wss://<homeserver>/quad/ws`) and the QuadClient project files.
Rooms and devices are discovered automatically, states arrive live, and every
package ships the same web UI for devices, rooms, a 12-hour activity history,
API keys, integrations and diagnostics.

## Packages

| Package                                                                  | For                                                                        | Mode             |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------- | ---------------- |
| **Standalone server** (`apps/server`, Docker image)                      | Apple Home via the built-in HomeKit bridge, and the server for all clients | Server           |
| [`homebridge-gira-hs`](packages/homebridge)                              | Homebridge                                                                 | Server or client |
| [Home Assistant add-on + `gira_hs` integration](packages/home-assistant) | Home Assistant                                                             | Server or client |
| [`iobroker.gira-hs`](packages/iobroker)                                  | ioBroker                                                                   | Server or client |
| [`@gira-hs/sdk`](packages/sdk)                                           | Your own Node.js apps                                                      | API client       |
| [`@gira-hs/mcp`](packages/mcp)                                           | Claude, Cursor and other MCP clients                                       | API client       |

## Server mode and client mode

- **Server mode:** the complete Gira Bridge server runs inside the package. It logs in
  to the HomeServer, keeps device states, hidden devices and the history, and serves
  the web UI, the REST/WebSocket API, API keys and MCP.
- **Client mode:** the package is only a client. It has no HomeServer login and talks
  to a **standalone server** through its API with an API key. Locally it brings its
  platform part (HomeKit, entities or ioBroker states) and its own web UI and users.

```text
Server mode   HomeServer ──QuadClient──▶ Homebridge [full Gira Bridge server] ──▶ Apple Home

Client mode   HomeServer ──QuadClient──▶ Standalone server [full Gira Bridge server]
                                              │ REST + WebSocket, API key
                                              ├──▶ Homebridge (client) ──▶ Apple Home
                                              ├──▶ Home Assistant (client) ──▶ entities
                                              ├──▶ ioBroker (client) ──▶ states
                                              └──▶ your app (@gira-hs/sdk), AI (MCP)
```

Use server mode with a single platform. With several platforms, run the standalone
server once and put every package in client mode, so the HomeServer serves one
connection and everything is managed in one place.
[More about the modes](https://henny263462.github.io/gira-hs4-bridge/docs/client-mode.html)

## Quick start

**Standalone (Docker, with HomeKit):**

```sh
docker run -d --name gira-bridge --restart unless-stopped --network host \
  -e GIRA_HS_BIND=0.0.0.0 -v gira-bridge-data:/data \
  ghcr.io/henny263462/gira-hs-bridge:latest
```

**Homebridge:** `npm install -g homebridge-gira-hs`, or search for _Gira HomeServer_ in the Homebridge UI.

**Home Assistant:** add `https://github.com/Henny263462/gira-hs4-bridge` as an add-on
repository, install _Gira HomeServer Bridge_, then add the _Gira HomeServer_ integration.

**ioBroker:** `npm install iobroker.gira-hs && iobroker add gira-hs` in `/opt/iobroker`.

Then open `http://<host>:8787`, create the admin (from another device, enter the
**setup code** from the log) and connect your HomeServer, or enter the standalone
server and an API key in client mode.

> Docker images, npm packages and the integration zip are published with the first
> release. Until then, build from source (below).

## Use it from your own code

```ts
import { createGiraClient } from "@gira-hs/sdk";

const gira = createGiraClient({
  baseUrl: "http://bridge.local:8787",
  apiKey: process.env.GIRA_API_KEY,
});

const devices = await gira.devices.list();
await gira.devices.setCapability("hs:device:102", "brightness", 60);
gira.events.subscribe((event) => console.log(event.type, event.payload));
```

Every bridge serves its OpenAPI description at `/api/v1/openapi.json`. AI assistants
connect with `npx @gira-hs/mcp` or over HTTP at `/mcp`.
[API, SDK & MCP docs](https://henny263462.github.io/gira-hs4-bridge/docs/sdk.html)

## Development

Requires Node.js 24 and the Vite+ CLI (`vp`).

```sh
vp install
vp run -r build       # build all packages (types resolve from dist)
vp check              # format, lint, type check
vp test               # unit and end-to-end tests against a fake HomeServer
NODE_ENV=production node apps/server/dist/index.mjs
```

| Path                                                                 | Contents                                                  |
| -------------------------------------------------------------------- | --------------------------------------------------------- |
| `apps/server`                                                        | Standalone server entry                                   |
| `apps/web`                                                           | Web UI (SvelteKit) shipped with every package             |
| `apps/website`                                                       | Website and docs, deployed to GitHub Pages                |
| `packages/product-host`                                              | Shared server: auth, API, WebSocket, client mode, history |
| `packages/protocol`, `runtime`, `project-parser`, `template-catalog` | HomeServer protocol, discovery and device model           |
| `packages/homekit`, `homebridge`, `home-assistant`, `iobroker`       | Platform packages                                         |
| `packages/sdk`, `mcp`, `api-contract`                                | Public API client, MCP server, API types                  |
| `docs/`                                                              | Architecture notes and protocol research (German)         |

Tests use synthetic fixtures and a fake HomeServer, never a real installation.
Releases are published by pushing a `v*` tag (see `.github/workflows/release.yml`).

## Security

The web UI and API require a login or an API key. The first admin is protected by a
one-time setup code, API keys have scopes and are stored hashed. Do not expose port
8787 to the internet. Report vulnerabilities through a
[private security advisory](https://github.com/Henny263462/gira-hs4-bridge/security/advisories/new).

## License

MIT. This is an independent project, not affiliated with or endorsed by
Gira Giersiepen GmbH & Co. KG. Gira and HomeServer are trademarks of their owners.
