import type { DeviceDto } from "@gira-hs/api-contract";

type StateValue = string | number;

export interface DeviceCapability {
  id: string;
  kind: string;
  writable: boolean;
  ko?: string;
  slot?: string;
}

export interface DeviceWithState extends Omit<DeviceDto, "capabilities"> {
  capabilities: DeviceCapability[];
  state: Record<string, StateValue>;
}

export interface DeviceDetail extends Omit<DeviceWithState, "roomIds"> {
  placements: Array<{
    id: string;
    roomId: string;
    label?: string;
  }>;
}

const percentKinds = new Set(["brightness"]);
const temperatureKinds = new Set(["temperature", "current_temperature", "target_temperature"]);

export function capabilityValue(
  capability: DeviceCapability,
  state: Record<string, StateValue>,
): StateValue | undefined {
  return (
    state[capability.id] ??
    state[capability.kind] ??
    (capability.ko ? state[capability.ko] : undefined)
  );
}

export function numericValue(value: StateValue | undefined, fallback = 0): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function isActive(value: StateValue | undefined): boolean {
  if (typeof value === "number") return value !== 0;
  return ["1", "true", "on", "yes"].includes(String(value).toLowerCase());
}

export function formatCapabilityValue(kind: string, value: StateValue | undefined): string {
  if (kind === "tilt") return "Stop command";
  if (value === undefined) return "No value";
  if (kind === "on" || kind === "binary" || kind === "contact") {
    if (kind === "contact") return isActive(value) ? "Open" : "Closed";
    return isActive(value) ? "On" : "Off";
  }
  if (kind === "position") return isActive(value) ? "Down · closing" : "Up · opening";
  if (percentKinds.has(kind)) return `${Math.round(numericValue(value))} %`;
  if (temperatureKinds.has(kind)) {
    return `${numericValue(value).toLocaleString(undefined, { maximumFractionDigits: 1 })} °C`;
  }
  return String(value);
}

export function capabilityLabel(kind: string): string {
  const labels: Record<string, string> = {
    on: "Power",
    binary: "Switch",
    brightness: "Brightness",
    position: "Direction",
    tilt: "Stop",
    target_temperature: "Target temperature",
    current_temperature: "Current temperature",
    temperature: "Temperature",
    contact: "Contact",
    numeric: "Value",
  };
  return labels[kind] ?? kind.replaceAll("_", " ");
}

export function deviceSummary(device: Pick<DeviceWithState, "capabilities" | "state">): string {
  const preferredKinds = [
    "on",
    "binary",
    "brightness",
    "position",
    "target_temperature",
    "current_temperature",
    "contact",
  ];
  const parts = preferredKinds.flatMap((kind) => {
    const capability = device.capabilities.find((item) => item.kind === kind);
    if (!capability) return [];
    const value = capabilityValue(capability, device.state);
    return value === undefined ? [] : [formatCapabilityValue(kind, value)];
  });
  return [...new Set(parts)].slice(0, 2).join(" · ") || "No live value";
}

export function patchState<T extends Pick<DeviceWithState, "capabilities" | "state">>(
  device: T,
  key: string,
  value: StateValue,
): T {
  const capability = device.capabilities.find(
    (item) => item.id === key || item.kind === key || item.ko === key,
  );
  if (!capability) return device;
  return {
    ...device,
    state: {
      ...device.state,
      [capability.id]: value,
      [capability.kind]: value,
      ...(capability.ko ? { [capability.ko]: value } : {}),
    },
  };
}
