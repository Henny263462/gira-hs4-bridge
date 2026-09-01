import { templateFamily } from "@gira-hs/model";
import type { Capability, CapabilityKind, CapabilityOperation, SemanticType } from "@gira-hs/model";
import type { MechanicalTemplate, ParsedDeviceDefinition } from "@gira-hs/project-parser";

export const CATALOG_VERSION = "1.0.0";

interface FamilyMapping {
  semanticType: SemanticType;
  capabilities: Array<{ kind: CapabilityKind; slot: string; operations: CapabilityOperation[] }>;
}

const FAMILIES: Record<string, FamilyMapping> = {
  "0-1": {
    semanticType: "dimmer",
    capabilities: [
      { kind: "on", slot: "dim_s", operations: ["toggle", "set"] },
      { kind: "brightness", slot: "dim_val", operations: ["numeric", "set"] },
      { kind: "momentary", slot: "dim_d", operations: ["step", "momentary"] },
    ],
  },
  "0-3": {
    semanticType: "blind",
    capabilities: [
      { kind: "position", slot: "jal_lz", operations: ["set"] },
      { kind: "tilt", slot: "jal_kz", operations: ["set"] },
    ],
  },
  "0-4": {
    semanticType: "thermostat",
    capabilities: [
      { kind: "current_temperature", slot: "temp_ist", operations: [] },
      { kind: "target_temperature", slot: "temp_soll", operations: ["numeric", "set"] },
    ],
  },
  "0-6": {
    semanticType: "contact",
    capabilities: [{ kind: "contact", slot: "door_val", operations: [] }],
  },
  "0-10": {
    semanticType: "scene",
    capabilities: [
      { kind: "scene_recall", slot: "scene_val", operations: ["recall"] },
      { kind: "scene_learn", slot: "scene_val", operations: ["learn"] },
    ],
  },
  "0-15": {
    semanticType: "binary",
    capabilities: [
      { kind: "binary", slot: "slot_bin_write", operations: ["set", "toggle"] },
      { kind: "binary", slot: "slot_bin_read", operations: [] },
    ],
  },
  "1-8": {
    semanticType: "setpoint",
    capabilities: [
      { kind: "target_temperature", slot: "Basissollwert", operations: ["numeric", "set"] },
      { kind: "target_temperature", slot: "temp_soll", operations: ["numeric", "set"] },
      { kind: "current_temperature", slot: "temp_ist", operations: [] },
    ],
  },
  "1-101": {
    semanticType: "switch",
    capabilities: [{ kind: "on", slot: "switch", operations: ["toggle", "set"] }],
  },
  "1-102": {
    semanticType: "dimmer",
    capabilities: [
      { kind: "on", slot: "switch", operations: ["toggle", "set"] },
      { kind: "brightness", slot: "dim_val", operations: ["numeric", "set"] },
    ],
  },
  "5-20": {
    semanticType: "dimmer",
    capabilities: [{ kind: "brightness", slot: "dim_val", operations: ["numeric", "set"] }],
  },
  "1-110": {
    semanticType: "pin",
    capabilities: [{ kind: "pin", slot: "slot_pin", operations: ["set"] }],
  },
  "1-117": {
    semanticType: "status",
    capabilities: [{ kind: "generic", slot: "slot_state2", operations: [] }],
  },
  "1-119": {
    semanticType: "scene",
    capabilities: [
      { kind: "scene_recall", slot: "slot_hs_scene", operations: ["recall"] },
      { kind: "scene_learn", slot: "slot_hs_scene", operations: ["learn"] },
    ],
  },
  "1-120": {
    semanticType: "light",
    capabilities: [{ kind: "generic", slot: "color", operations: ["set"] }],
  },
  "1-125": {
    semanticType: "numeric",
    capabilities: [{ kind: "numeric", slot: "slot_value", operations: ["numeric"] }],
  },
  "5-8": {
    semanticType: "window",
    capabilities: [{ kind: "contact", slot: "win_status", operations: [] }],
  },
  "5-21": {
    semanticType: "visual",
    capabilities: [],
  },
  "5-25": {
    semanticType: "button",
    capabilities: [{ kind: "momentary", slot: "Taster", operations: ["set", "momentary"] }],
  },
};

export interface CatalogResult {
  semanticType: SemanticType;
  capabilities: Capability[];
  unknown: boolean;
}

function operationsFromMechanical(raw: string[]): CapabilityOperation[] {
  const operations: CapabilityOperation[] = [];
  for (const item of raw) {
    if (item === "toggle") operations.push("toggle");
    else if (item === "set") operations.push("set");
    else if (item === "action_num" || item === "slide") operations.push("numeric");
    else if (item.startsWith("step")) operations.push("step");
    else if (item === "sc_recall") operations.push("recall");
    else if (item === "sc_learn") operations.push("learn");
    else if (item === "action_down" || item === "action_up") operations.push("momentary");
  }
  return [...new Set(operations)];
}

export function applyCatalog(
  device: ParsedDeviceDefinition,
  mechanical: MechanicalTemplate | undefined,
): CatalogResult {
  const family = templateFamily(device.template);
  const mapping = FAMILIES[family];
  const unknown = !mapping;
  const semanticType: SemanticType =
    mapping?.semanticType ?? (device.template === "5-21" ? "visual" : "unknown");

  const capabilities: Capability[] = [];
  if (mapping) {
    for (const cap of mapping.capabilities) {
      const connect = device.connects.find((item) => item.slot === cap.slot);
      const mech = mechanical?.slots.get(cap.slot);
      capabilities.push({
        id: `${cap.kind}:${cap.slot}`,
        kind: cap.kind,
        slot: cap.slot,
        ko: connect?.ko,
        operations:
          cap.operations.length > 0
            ? cap.operations
            : operationsFromMechanical(mech?.operations ?? []),
        writable: Boolean(mech?.writable) && Boolean(connect?.ko),
      });
    }
  } else if (mechanical) {
    for (const slot of mechanical.slots.values()) {
      const connect = device.connects.find((item) => item.slot === slot.slot);
      capabilities.push({
        id: `generic:${slot.slot}`,
        kind: "generic",
        slot: slot.slot,
        ko: connect?.ko,
        operations: operationsFromMechanical(slot.operations),
        writable: slot.writable && Boolean(connect?.ko),
      });
    }
  }

  return { semanticType, capabilities, unknown };
}

export function knownFamilies(): string[] {
  return Object.keys(FAMILIES);
}
