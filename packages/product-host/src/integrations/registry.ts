import type {
  HostDistribution,
  HostResponse,
  IntegrationConnection,
  IntegrationLifecycle,
  IntegrationStatus,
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
  { id: "homebridge", name: "Homebridge", hideIn: ["home-assistant", "iobroker"] },
  { id: "home-assistant", name: "Home Assistant", comingSoon: true },
  { id: "iobroker", name: "ioBroker", comingSoon: true },
];

function displayName(id: string, fallback?: string): string {
  return fallback ?? CATALOG.find((item) => item.id === id)?.name ?? id;
}

function detailFor(item: IntegrationStatus, distribution: HostDistribution): string {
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
    return `Active. Embedded${version}.`;
  }
  if (item.id === "homebridge" && distribution === "standalone") {
    return "External connection supported. Point homebridge-gira-hs at this API with an API key.";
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
      item.detail = detailFor(item, this.distribution);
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
      const status: IntegrationLifecycle = catalog.comingSoon
        ? "coming_soon"
        : catalog.id === "homebridge" && this.distribution === "standalone"
          ? "available"
          : "available";
      const item: IntegrationStatus = {
        id: catalog.id,
        name: catalog.name,
        connection: catalog.comingSoon
          ? "none"
          : catalog.id === "homebridge" && this.distribution === "standalone"
            ? "api"
            : "none",
        status,
        detail: "",
      };
      item.detail = detailFor(item, this.distribution);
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
}): HostResponse {
  const integrations = input.registry.list();
  return {
    distribution: input.distribution,
    version: input.version,
    managementEnabled: input.managementEnabled,
    integrations,
    capabilities: {
      api: input.managementEnabled,
      websocket: input.managementEnabled,
      mcp: input.managementEnabled,
      apiKeys: input.managementEnabled,
      homekit:
        input.distribution === "standalone" && integrations.some((item) => item.id === "homekit"),
    },
  };
}
