export interface CodeTab {
  id: string;
  label: string;
  code: string;
}

export interface Guide {
  intro: string;
  preset: string;
  keyHint: string;
  installTitle: string;
  install: string;
  installCommand: string;
  configTitle: string;
  configHint: string;
  config: (url: string) => CodeTab[];
  finishTitle: string;
  finish: string;
  serverNote: string;
}

export interface IntegrationCard {
  id: string;
  status?: string;
  href?: string;
}

export const catalog: Record<string, { blurb: string }> = {
  homekit: { blurb: "Control HomeServer devices in Apple Home and with Siri." },
  homebridge: { blurb: "Add the devices to an existing Homebridge installation." },
  "home-assistant": { blurb: "Native integration for Home Assistant." },
  iobroker: { blurb: "Adapter for ioBroker automations." },
  mcp: { blurb: "Let Claude, Cursor and other assistants read and switch devices." },
};

export const distributionLabels: Record<string, string> = {
  standalone: "Standalone",
  homebridge: "Homebridge plugin",
  "home-assistant": "Home Assistant",
  iobroker: "ioBroker",
};

export const advertisers: [string, string, string][] = [
  ["ciao", "Ciao", "Built in, works everywhere"],
  ["bonjour", "Bonjour", "Apple mDNS service"],
  ["avahi", "Avahi", "Linux system daemon"],
];

export function status(item: IntegrationCard): { tone: string; label: string } {
  if (item.status === "active") return { tone: "ok", label: "Active" };
  if (item.status === "available") return { tone: "idle", label: "Available" };
  if (item.status === "coming_soon") return { tone: "idle", label: "Coming soon" };
  return { tone: "idle", label: "Off" };
}

export function hrefFor(item: IntegrationCard): string {
  return item.href ?? `/integrations?id=${encodeURIComponent(item.id)}`;
}

const json = (value: unknown) => JSON.stringify(value, null, 2);

export const guides: Record<string, Guide> = {
  homebridge: {
    intro: "The Homebridge plugin hosts its own web UI and takes the devices from this bridge.",
    preset: "full-access",
    keyHint:
      "Use “Admin” access so the plugin’s web UI can also hide devices and change settings here.",
    installTitle: "Install the plugin",
    install:
      "In the Homebridge UI open <em>Plugins</em> and search for <code>homebridge-gira-hs</code>, or run:",
    installCommand: "npm install -g homebridge-gira-hs",
    configTitle: "Choose client mode",
    configHint:
      "In the plugin settings pick <em>Client</em>, or paste this into the <code>platforms</code> list.",
    config: (url) => [
      {
        id: "json",
        label: "config.json",
        code: json({
          platform: "GiraHomeServer",
          name: "Gira HomeServer",
          mode: "client",
          client: { url, apiKey: "gira_…" },
        }),
      },
    ],
    finishTitle: "Restart Homebridge",
    finish: "Devices appear within a few seconds. Hidden devices are left out.",
    serverNote:
      "In server mode the plugin connects to the HomeServer itself and does not need this bridge.",
  },
  iobroker: {
    intro:
      "The ioBroker adapter hosts its own web UI and mirrors the devices from this bridge as states.",
    preset: "full-access",
    keyHint:
      "Use “Admin” access so the adapter’s web UI can also hide devices and change settings here.",
    installTitle: "Install the adapter",
    install:
      "In ioBroker Admin open <em>Adapters</em> and install <code>gira-hs</code>, or run on the ioBroker host:",
    installCommand: "iobroker add gira-hs",
    configTitle: "Choose client mode",
    configHint: "Open the instance settings, pick <em>Client</em> and enter address and key:",
    config: (url) => [
      {
        id: "cfg",
        label: "Instance settings",
        code: json({ mode: "client", serverUrl: url, serverApiKey: "gira_…" }),
      },
    ],
    finishTitle: "Save and start",
    finish: "States appear under gira-hs.0.devices. Writing a state switches the device.",
    serverNote:
      "In server mode the adapter connects to the HomeServer itself and does not need this bridge.",
  },
  "home-assistant": {
    intro:
      "Use the add-on as client (own web UI), or add just the integration for entities in Home Assistant.",
    preset: "full-access",
    keyHint: "Use “Admin” for the add-on. The integration alone works with “Automation” access.",
    installTitle: "Install add-on and integration",
    install:
      "Add the Gira repository under <em>Settings → Add-ons → Add-on store → Repositories</em>, install <em>Gira HomeServer Bridge</em>, and copy <code>custom_components/gira_hs</code> into your config folder (or use HACS).",
    installCommand: "",
    configTitle: "Configure",
    configHint:
      "Add-on options for client mode, and the values the integration asks for under <em>Settings → Devices & services → Add integration → Gira HomeServer</em>:",
    config: (url) => [
      {
        id: "addon",
        label: "Add-on options",
        code: `mode: client\nserver_url: ${url}\nserver_api_key: gira_…`,
      },
      { id: "integration", label: "Integration", code: json({ url, api_key: "gira_…" }) },
    ],
    finishTitle: "Start and check",
    finish: "Lights, covers, climate, sensors and scenes show up as entities and update live.",
    serverNote:
      "In server mode the add-on connects to the HomeServer itself; point the integration at the add-on instead.",
  },
};
