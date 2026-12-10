import type {
  HostDistribution,
  HostResponse,
  IntegrationConnection,
  IntegrationLifecycle,
  IntegrationStatus,
  InstanceMode,
} from "@gira-hs/api-contract";

export interface EmbeddedIntegration {
  id: string;
  name?: string;
  version?: string;
}

export interface RegisteredIntegration {
  id: string;
  name: string;
  connection: Exclude<IntegrationConnection, "none">;
  status: Extract<IntegrationLifecycle, "active" | "inactive">;
  version?: string;
}

export interface IntegrationAdapter {
  id: string;
  name: string;
  version?: string;
  connection?: Exclude<IntegrationConnection, "none">;
  start(): Promise<void>;
  stop(): Promise<void>;
}

interface CatalogItem {
  id: string;
  name: string;
  comingSoon?: boolean;
  standaloneOnly?: boolean;
  hideIn?: HostDistribution[];
}

const CATALOG: CatalogItem[] = [
  { id: "homekit", name: "HomeKit", standaloneOnly: true },
  // Every distribution in server mode can serve the other platforms over the API.
  { id: "homebridge", name: "Homebridge" },
  { id: "home-assistant", name: "Home Assistant" },
  { id: "iobroker", name: "ioBroker" },
];

function displayName(id: string, fallback?: string): string {
  return fallback ?? CATALOG.find((item) => item.id === id)?.name ?? id;
}

function detailFor(item: IntegrationStatus): string {
  if (item.status === "coming_soon") {
    return "Same API contract, auth model, device model, and web UI. Coming soon.";
  }
  if (item.connection === "embedded" && item.status === "active") {
    const version = item.version ? ` v${item.version}` : "";
    if (item.id === "homebridge") {
      return `Active. Embedded management server is running inside the plugin${version}.`;
    }
    if (item.id === "homekit") {
      return `Active. Standalone HomeKit bridge${version}.`;
    }
    if (item.id === "iobroker") {
      return `Active. Running inside ioBroker as adapter${version}; devices are mirrored as states.`;
    }
    if (item.id === "home-assistant") {
      return `Active. Running as Home Assistant add-on${version}.`;
    }
    return `Active. Embedded${version}.`;
  }
  if (item.connection === "api" && item.status === "available") {
    switch (item.id) {
      case "homebridge":
        return "Install homebridge-gira-hs in client mode and point it at this bridge with an API key.";
      case "iobroker":
        return "Install the gira-hs adapter in client mode and point it at this bridge with an API key.";
      case "home-assistant":
        return "Install the add-on in client mode, or add the Gira HomeServer integration with an API key.";
    }
  }
  if (item.connection === "api") {
    return "Connected over the public API.";
  }
  return "Available.";
}

export class IntegrationRegistry {
  private readonly registered = new Map<string, RegisteredIntegration>();

  constructor(
    readonly distribution: HostDistribution,
    embedded: EmbeddedIntegration[] = [],
  ) {
    for (const item of embedded) {
      this.register({
        id: item.id,
        name: displayName(item.id, item.name),
        connection: "embedded",
        status: "active",
        version: item.version,
      });
    }
  }

  register(item: RegisteredIntegration): void {
    this.registered.set(item.id, { ...item, name: displayName(item.id, item.name) });
  }

  unregister(id: string): void {
    this.registered.delete(id);
  }

  get(id: string): RegisteredIntegration | undefined {
    return this.registered.get(id);
  }

  listRegistered(): RegisteredIntegration[] {
    return [...this.registered.values()];
  }

  list(): IntegrationStatus[] {
    const seen = new Set<string>();
    const items: IntegrationStatus[] = [];
    for (const registered of this.registered.values()) {
      seen.add(registered.id);
      const item: IntegrationStatus = {
        id: registered.id,
        name: registered.name,
        connection: registered.connection,
        status: registered.status,
        version: registered.version,
        detail: "",
      };
      item.detail = detailFor(item);
      items.push(item);
    }
    for (const catalog of CATALOG) {
      if (seen.has(catalog.id)) {
        continue;
      }
      if (catalog.standaloneOnly && this.distribution !== "standalone") {
        continue;
      }
      if (catalog.hideIn?.includes(this.distribution)) {
        continue;
      }
      const status: IntegrationLifecycle = catalog.comingSoon ? "coming_soon" : "available";
      const item: IntegrationStatus = {
        id: catalog.id,
        name: catalog.name,
        // Every platform plugin can use this bridge as its server over the API.
        connection: catalog.comingSoon || catalog.standaloneOnly ? "none" : "api",
        status,
        detail: "",
      };
      item.detail = detailFor(item);
      items.push(item);
    }
    return items;
  }
}

export function hostHeadline(distribution: HostDistribution): string {
  switch (distribution) {
    case "homebridge":
      return "Running inside Homebridge";
    case "home-assistant":
      return "Running inside Home Assistant";
    case "iobroker":
      return "Running inside ioBroker";
    default:
      return "Running as Standalone";
  }
}

export function buildHostResponse(input: {
  distribution: HostDistribution;
  version: string;
  managementEnabled: boolean;
  registry: IntegrationRegistry;
  instanceMode?: InstanceMode;
}): HostResponse {
  const integrations = input.registry.list();
  return {
    distribution: input.distribution,
    instanceMode: input.instanceMode ?? "server",
    version: input.version,
    managementEnabled: input.managementEnabled,
    integrations,
    capabilities: {
      api: input.managementEnabled,
      websocket: input.managementEnabled,
      mcp: input.managementEnabled && input.instanceMode !== "client",
      apiKeys: input.managementEnabled,
      homekit:
        input.distribution === "standalone" && integrations.some((item) => item.id === "homekit"),
    },
  };
}
