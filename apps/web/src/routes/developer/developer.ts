export interface Preset {
  id: string;
  name: string;
  summary: string;
  scopes: string[];
}

export interface QuickstartContext {
  origin: string;
  baseUrl: string;
  wsUrl: string;
  keyText: string;
  sdk: { install?: string; packageName?: string } | null;
  mcp: { stdio?: { packageName?: string } } | null;
}

export const presets: Preset[] = [
  {
    id: "read-only",
    name: "Read only",
    summary: "Dashboards and monitoring. Can read devices, rooms and diagnostics.",
    scopes: ["devices:read", "rooms:read", "diagnostics:read", "integrations:read"],
  },
  {
    id: "automation",
    name: "Automation",
    summary: "Scripts, Homebridge, Node-RED. Can read and switch devices.",
    scopes: [
      "devices:read",
      "devices:write",
      "rooms:read",
      "diagnostics:read",
      "integrations:read",
    ],
  },
  {
    id: "mcp",
    name: "AI assistant",
    summary: "Claude, Cursor and other MCP clients. Can read and switch devices.",
    scopes: [
      "mcp",
      "mcp:read",
      "mcp:write",
      "devices:read",
      "devices:write",
      "rooms:read",
      "diagnostics:read",
      "integrations:read",
    ],
  },
  {
    id: "full-access",
    name: "Admin",
    summary: "Everything, including settings and other keys. Use sparingly.",
    scopes: ["admin"],
  },
];

export const presetOf = (id: string) => presets.find((item) => item.id === id);

export const presetFor = (scopes: string[]) =>
  presets.find(
    (item) =>
      item.scopes.length === scopes.length && item.scopes.every((scope) => scopes.includes(scope)),
  );

export const relative = (value: string | undefined | null) => {
  if (!value) return "Never";
  const seconds = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return "Just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  if (seconds < 86400 * 30) return `${Math.floor(seconds / 86400)} d ago`;
  return new Date(value).toLocaleDateString();
};

export function quickstartTabs({ origin, baseUrl, wsUrl, keyText, sdk, mcp }: QuickstartContext) {
  return [
    {
      id: "curl",
      label: "cURL",
      code: `curl ${baseUrl}/devices \\\n  -H "Authorization: Bearer ${keyText}"\n\n# Switch a light on\ncurl -X PUT ${baseUrl}/devices/<id>/capabilities/on \\\n  -H "Authorization: Bearer ${keyText}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"value": 1}'`,
    },
    {
      id: "sdk",
      label: "TypeScript",
      code: `// ${sdk?.install ?? "npm install gira-hs-sdk"}\nimport { createGiraClient } from "${sdk?.packageName ?? "gira-hs-sdk"}";\n\nconst gira = createGiraClient({\n  baseUrl: "${origin}",\n  apiKey: process.env.GIRA_API_KEY,\n});\n\nconst devices = await gira.devices.list();\nawait gira.devices.setCapability(devices[0].id, "on", 1);\n\ngira.events.subscribe((event) => console.log(event));`,
    },
    {
      id: "mcp",
      label: "MCP client",
      code: JSON.stringify(
        {
          mcpServers: {
            gira: {
              command: "npx",
              args: ["-y", mcp?.stdio?.packageName ?? "gira-hs-mcp"],
              env: { GIRA_HS_URL: origin, GIRA_HS_API_KEY: keyText },
            },
          },
        },
        null,
        2,
      ),
      note: "Claude Desktop: Settings → Developer → Edit config. Cursor: ~/.cursor/mcp.json",
    },
    {
      id: "ws",
      label: "WebSocket",
      code: `const ws = new WebSocket("${wsUrl}", {\n  headers: { Authorization: "Bearer ${keyText}" },\n});\n\nws.onmessage = (message) => {\n  const event = JSON.parse(message.data);\n  // { type: "capability", deviceId, capability, value, ... }\n};`,
    },
  ];
}
