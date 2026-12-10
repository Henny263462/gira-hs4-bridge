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

export type Category = "lights" | "shading" | "climate" | "sensors" | "scenes" | "other";

export const CATEGORY_LABELS: Record<Category, string> = {
  lights: "Lights",
  shading: "Shading",
  climate: "Climate",
  sensors: "Sensors",
  scenes: "Scenes",
  other: "Other",
};

export const CATEGORY_ORDER: Category[] = [
  "lights",
  "shading",
  "climate",
  "sensors",
  "scenes",
  "other",
];

export function categoryOf(device: Pick<DeviceWithState, "semanticType">): Category {
  switch (device.semanticType) {
    case "light":
    case "dimmer":
    case "switch":
      return "lights";
    case "blind":
    case "cover":
      return "shading";
    case "thermostat":
    case "setpoint":
      return "climate";
    case "contact":
    case "window":
    case "sensor":
    case "binary":
    case "status":
    case "numeric":
      return "sensors";
    case "scene":
    case "button":
      return "scenes";
    default:
      return "other";
  }
}

export function capabilityOf(
  device: Pick<DeviceWithState, "capabilities">,
  ...kinds: string[]
): DeviceCapability | undefined {
  for (const kind of kinds) {
    const found = device.capabilities.find((item) => item.kind === kind);
    if (found) return found;
  }
  return undefined;
}

export function valueOf(
  device: Pick<DeviceWithState, "capabilities" | "state">,
  ...kinds: string[]
): StateValue | undefined {
  const capability = capabilityOf(device, ...kinds);
  return capability ? capabilityValue(capability, device.state) : undefined;
}

/** A light/switch that is on, a blind that is down, or a window that is open. */
export function isOn(
  device: Pick<DeviceWithState, "capabilities" | "state" | "semanticType">,
): boolean {
  const category = categoryOf(device);
  if (category === "lights") {
    const on = valueOf(device, "on", "binary");
    if (on !== undefined) return isActive(on);
    return numericValue(valueOf(device, "brightness")) > 0;
  }
  if (category === "shading") return isActive(valueOf(device, "position"));
  if (category === "sensors") return isActive(valueOf(device, "contact", "binary"));
  return false;
}

export function temperatureOf(
  device: Pick<DeviceWithState, "capabilities" | "state">,
): number | undefined {
  const value = valueOf(device, "current_temperature", "temperature");
  if (value === undefined) return undefined;
  const parsed = numericValue(value, Number.NaN);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export const formatTemp = (value: number | undefined, digits = 1): string =>
  value === undefined
    ? "—"
    : `${value.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits })}°`;

/** Short human state for a tile or table row. */
export function stateText(
  device: Pick<DeviceWithState, "capabilities" | "state" | "semanticType">,
): string {
  const category = categoryOf(device);
  if (category === "lights") {
    if (!isOn(device)) return "Off";
    const brightness = valueOf(device, "brightness");
    const level = Math.round(numericValue(brightness));
    return brightness !== undefined && level > 0 ? `${level} %` : "On";
  }
  if (category === "shading") {
    const position = valueOf(device, "position");
    if (position === undefined) return "—";
    return isActive(position) ? "Down" : "Up";
  }
  if (category === "climate") {
    const current = temperatureOf(device);
    const target = valueOf(device, "target_temperature");
    if (current !== undefined) return formatTemp(current);
    return target !== undefined ? `Set ${formatTemp(numericValue(target))}` : "—";
  }
  if (
    device.semanticType === "window" ||
    device.capabilities.some((item) => item.kind === "contact")
  ) {
    const contact = valueOf(device, "contact");
    if (contact !== undefined) return isActive(contact) ? "Open" : "Closed";
  }
  return deviceSummary(device as DeviceWithState);
}
