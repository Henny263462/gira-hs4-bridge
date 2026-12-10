// Which build of the bridge is serving this UI (standalone, Homebridge, …) and
// whether it is a server or a client of another bridge instance.

export type InstanceMode = "server" | "client";

export const DISTRIBUTION_NAMES: Record<string, string> = {
  standalone: "Standalone",
  homebridge: "Homebridge",
  "home-assistant": "Home Assistant",
  iobroker: "ioBroker",
};

export const instance = $state({
  mode: "server" as InstanceMode,
  distribution: "standalone",
  loaded: false,
});

export function setInstance(status: { instanceMode?: InstanceMode; distribution?: string }): void {
  instance.mode = status.instanceMode === "client" ? "client" : "server";
  instance.distribution = status.distribution ?? "standalone";
  instance.loaded = true;
}

/** Sidebar subtitle, e.g. "for Homebridge · Client". */
export function instanceSubtitle(): string {
  const where =
    instance.distribution === "standalone"
      ? "HomeServer 4"
      : `for ${DISTRIBUTION_NAMES[instance.distribution] ?? instance.distribution}`;
  return instance.mode === "client" ? `${where} · Client` : where;
}
