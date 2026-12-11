import { descendants, parseXml } from "@gira-hs/protocol";

export interface MechanicalSlot {
  slot: string;
  readable: boolean;
  writable: boolean;
  operations: string[];
}

export interface MechanicalTemplate {
  id: string;
  slots: Map<string, MechanicalSlot>;
}

export function parseClientTemplates(xml: string): Map<string, MechanicalTemplate> {
  const root = parseXml(xml);
  const templates = new Map<string, MechanicalTemplate>();
  for (const template of descendants(root, "template")) {
    const id = template.attributes.id ?? "";
    const slots = new Map<string, MechanicalSlot>();
    const ensure = (slot: string): MechanicalSlot => {
      const existing = slots.get(slot);
      if (existing) {
        return existing;
      }
      const created: MechanicalSlot = { slot, readable: false, writable: false, operations: [] };
      slots.set(slot, created);
      return created;
    };
    for (const action of [
      ...descendants(template, "action_down"),
      ...descendants(template, "action_up"),
    ]) {
      const slot = action.attributes.slot ?? "";
      if (!slot) {
        continue;
      }
      const entry = ensure(slot);
      entry.writable = true;
      const type = action.attributes.type ?? "set";
      if (!entry.operations.includes(type)) {
        entry.operations.push(type);
      }
    }
    for (const numeric of descendants(template, "action_num")) {
      const slot = numeric.attributes.slot ?? "";
      if (!slot) {
        continue;
      }
      const entry = ensure(slot);
      entry.writable = true;
      if (!entry.operations.includes("action_num")) {
        entry.operations.push("action_num");
      }
    }
    for (const slide of descendants(template, "slide")) {
      const slot = slide.attributes.slot ?? "";
      if (!slot) {
        continue;
      }
      const entry = ensure(slot);
      entry.writable = true;
      entry.readable = true;
      if (!entry.operations.includes("slide")) {
        entry.operations.push("slide");
      }
    }
    for (const reader of [
      ...descendants(template, "value_slot"),
      ...descendants(template, "case_slot"),
    ]) {
      const slot = reader.attributes.slot ?? "";
      if (!slot) {
        continue;
      }
      ensure(slot).readable = true;
    }
    for (const visible of descendants(template, "visible")) {
      const slot = visible.attributes.slot ?? "";
      if (slot) {
        ensure(slot).readable = true;
      }
    }
    templates.set(id, { id, slots });
  }
  return templates;
}
