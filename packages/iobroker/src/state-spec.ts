import type { BridgeCapability, BridgeDevice } from "@gira-hs/integration-sdk";

export type StateValue = string | number | boolean | null;

export interface StateSpec {
  type: "boolean" | "number" | "string" | "mixed";
  role: string;
  read: boolean;
  write: boolean;
  unit?: string;
  min?: number;
  max?: number;
  states?: Record<string, string>;
  name: string;
  toBridge?: (value: StateValue) => string | number | boolean;
  fromBridge?: (value: unknown) => StateValue;
}

const truthy = (value: unknown): boolean =>
  typeof value === "number"
    ? value !== 0
    : typeof value === "boolean"
      ? value
      : ["1", "true", "on", "yes"].includes(String(value).toLowerCase());

const numeric = (value: unknown): number | null => {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

const bool = { toBridge: (value: StateValue) => (truthy(value) ? 1 : 0), fromBridge: truthy };
const num = {
  toBridge: (value: StateValue) => Number(value),
  fromBridge: (value: unknown) => numeric(value),
};

export function stateSpec(
  device: BridgeDevice,
  capability: BridgeCapability,
): StateSpec | undefined {
  const write = capability.writable;
  switch (capability.kind) {
    case "on":
      return {
        ...bool,
        name: "Power",
        type: "boolean",
        role:
          device.semanticType === "light" || device.semanticType === "dimmer"
            ? "switch.light"
            : "switch",
        read: true,
        write,
      };
    case "binary":
      return {
        ...bool,
        name: "Switch",
        type: "boolean",
        role: write ? "switch" : "sensor",
        read: true,
        write,
      };
    case "brightness":
      return {
        ...num,
        name: "Brightness",
        type: "number",
        role: "level.dimmer",
        unit: "%",
        min: 0,
        max: 100,
        read: true,
        write,
      };
    case "position":
      return {
        ...bool,
        name: "Direction",
        type: "boolean",
        role: "switch",
        states: { false: "Up", true: "Down" },
        read: true,
        write,
      };
    case "tilt":
      return {
        name: "Stop",
        type: "boolean",
        role: "button.stop",
        read: false,
        write,
        toBridge: () => 1,
      };
    case "target_temperature":
      return {
        ...num,
        name: "Setpoint",
        type: "number",
        role: "level.temperature",
        unit: "°C",
        read: true,
        write,
      };
    case "current_temperature":
      return {
        ...num,
        name: "Temperature",
        type: "number",
        role: "value.temperature",
        unit: "°C",
        read: true,
        write: false,
      };
    case "contact":
      return {
        ...bool,
        name: "Open",
        type: "boolean",
        role: "sensor.window",
        read: true,
        write: false,
      };
    case "numeric":
      return {
        ...num,
        name: "Value",
        type: "number",
        role: write ? "level" : "value",
        read: true,
        write,
      };
    case "scene_recall":
      return {
        name: "Recall",
        type: "number",
        role: "level",
        read: false,
        write,
        toBridge: (value) => Number(value),
      };
    case "momentary":
      return {
        name: "Press",
        type: "boolean",
        role: "button",
        read: false,
        write,
        toBridge: () => 1,
      };
    default:
      return undefined;
  }
}

export function safeId(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]+/g, "_");
}

export function capabilityKey(capability: BridgeCapability, all: BridgeCapability[]): string {
  const duplicate = all.filter((item) => item.kind === capability.kind).length > 1;
  return safeId(duplicate ? capability.id : capability.kind);
}
