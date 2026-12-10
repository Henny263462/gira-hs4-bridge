import { API_PREFIX, API_VERSION, MCP_HTTP_PATH } from "./constants.ts";

export const OPENAPI_DOCUMENT = {
  openapi: "3.1.0",
  info: {
    title: "Gira HomeServer Bridge API",
    version: API_VERSION,
    description:
      "Normalized public API for the shared Gira product host. Consumers use deviceId, capability, and value — not QuadClient protocol frames.",
  },
  servers: [{ url: "http://127.0.0.1:8787" }],
  components: {
    securitySchemes: {
      session: { type: "apiKey", in: "cookie", name: "gira_hs_session" },
      apiKey: { type: "http", scheme: "bearer", bearerFormat: "gira" },
    },
  },
  security: [{ session: [] }, { apiKey: [] }],
  paths: {
    [`${API_PREFIX}/status`]: {
      get: {
        summary: "Connection and API status",
        responses: { "200": { description: "Status" } },
      },
    },
    [`${API_PREFIX}/host`]: {
      get: {
        summary: "Distribution, version, and integration registry",
        responses: { "200": { description: "Host" } },
      },
    },
    [`${API_PREFIX}/integrations`]: {
      get: {
        summary: "Embedded and available integrations",
        responses: { "200": { description: "Integrations" } },
      },
    },
    [`${API_PREFIX}/floors`]: {
      get: { summary: "Visible floors", responses: { "200": { description: "Floors" } } },
    },
    [`${API_PREFIX}/rooms`]: {
      get: { summary: "Visible rooms", responses: { "200": { description: "Rooms" } } },
    },
    [`${API_PREFIX}/devices`]: {
      get: { summary: "Discovered devices", responses: { "200": { description: "Devices" } } },
    },
    [`${API_PREFIX}/devices/{id}`]: {
      get: {
        summary: "Device detail",
        parameters: [{ in: "path", name: "id", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "Device" }, "404": { description: "Not found" } },
      },
    },
    [`${API_PREFIX}/states`]: {
      get: { summary: "State of every device", responses: { "200": { description: "States" } } },
    },
    [`${API_PREFIX}/instance`]: {
      get: {
        summary: "Server or client mode and the server this client uses",
        responses: { "200": { description: "Instance" } },
      },
      put: {
        summary: "Set the bridge server of a client instance",
        responses: { "200": { description: "Saved" } },
      },
    },
    [`${API_PREFIX}/devices/{id}/state`]: {
      get: {
        summary: "Capability-keyed device state",
        parameters: [{ in: "path", name: "id", required: true, schema: { type: "string" } }],
        responses: { "200": { description: "State" }, "404": { description: "Not found" } },
      },
    },
    [`${API_PREFIX}/devices/{id}/capabilities/{capability}`]: {
      put: {
        summary: "Write a writable capability",
        parameters: [
          { in: "path", name: "id", required: true, schema: { type: "string" } },
          { in: "path", name: "capability", required: true, schema: { type: "string" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["value"],
                properties: {
                  value: { oneOf: [{ type: "string" }, { type: "number" }, { type: "boolean" }] },
                },
              },
            },
          },
        },
        responses: { "200": { description: "Accepted" }, "400": { description: "Rejected" } },
      },
    },
    [`${API_PREFIX}/datapoints`]: {
      get: { summary: "Datapoints", responses: { "200": { description: "Datapoints" } } },
    },
    [`${API_PREFIX}/discovery/rescan`]: {
      post: {
        summary: "Repeat type 94/95 scan",
        responses: { "200": { description: "Scan started" } },
      },
    },
    [`${API_PREFIX}/diagnostics`]: {
      get: {
        summary: "Diagnostics without secrets",
        responses: { "200": { description: "Diagnostics" } },
      },
    },
    [`${API_PREFIX}/api-keys`]: {
      get: { summary: "List API key metadata", responses: { "200": { description: "Keys" } } },
      post: {
        summary: "Create an API key",
        responses: { "201": { description: "Created with token" } },
      },
    },
    [`${API_PREFIX}/api-keys/{id}`]: {
      patch: {
        summary: "Update API key metadata",
        responses: { "200": { description: "Updated" } },
      },
      delete: { summary: "Revoke an API key", responses: { "200": { description: "Revoked" } } },
    },
    [`${API_PREFIX}/mcp`]: {
      get: { summary: "MCP server metadata", responses: { "200": { description: "MCP" } } },
    },
    [`${API_PREFIX}/openapi.json`]: {
      get: { summary: "OpenAPI document", responses: { "200": { description: "OpenAPI 3.1" } } },
    },
    [`${API_PREFIX}/ws`]: {
      get: {
        summary: "Authenticated WebSocket event stream",
        responses: {
          "101": { description: "Switching protocols" },
          "401": { description: "Unauthorized" },
        },
      },
    },
    [MCP_HTTP_PATH]: {
      post: { summary: "MCP Streamable HTTP", responses: { "200": { description: "JSON-RPC" } } },
    },
  },
} as const;
