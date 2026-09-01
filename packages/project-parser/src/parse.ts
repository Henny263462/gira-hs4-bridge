import { deviceId, koId, parseGroupMask, placementId, ProjectParseError } from "@gira-hs/model";
import type { Floor, Placement, PluginInstance, Room, UnresolvedConnect } from "@gira-hs/model";
import { childrenNamed, descendant, descendants, parseXml } from "@gira-hs/protocol";
import type { XmlElement } from "@gira-hs/protocol";

export interface ParsedTag {
  id: string;
  ko: string;
}

export interface ParsedConnect {
  slot: string;
  tag?: string;
  id?: string;
  ko?: string;
  unresolved?: UnresolvedConnect;
}

export interface ParsedDeviceDefinition {
  id: string;
  name: string;
  template: string;
  timerKey?: string;
  connects: ParsedConnect[];
  parameters: Array<{ parameter: string; value: string; type?: string }>;
}

export interface ParsedProject {
  floors: Floor[];
  rooms: Room[];
  tags: Map<string, ParsedTag>;
  devices: ParsedDeviceDefinition[];
  placements: Placement[];
  unresolvedConnects: UnresolvedConnect[];
  timers: Array<{ id: string; key: string }>;
  menuKoIds: string[];
  pluginHints: string[];
}

export function parseClientProject(xml: string): ParsedProject {
  let root: XmlElement;
  try {
    root = parseXml(xml);
  } catch (error) {
    throw new ProjectParseError("Failed to parse client_project.xml", { cause: error });
  }
  if (root.name !== "project") {
    throw new ProjectParseError("Root element is not <project>");
  }

  const tags = new Map<string, ParsedTag>();
  const tagsRoot = descendant(root, "tags");
  if (tagsRoot) {
    for (const tag of childrenNamed(tagsRoot, "tag")) {
      const id = tag.attributes.id ?? "";
      const ko = tag.attributes.ko ?? id;
      if (id) {
        tags.set(id, { id, ko });
      }
    }
  }

  const floors: Floor[] = [];
  const rooms: Room[] = [];
  const roomsRoot = descendant(root, "rooms");
  if (roomsRoot) {
    for (const floor of childrenNamed(roomsRoot, "floor")) {
      floors.push({
        uid: floor.attributes.uid ?? "",
        parent: floor.attributes.parent ?? "",
        name: floor.attributes.txt ?? "",
        groupMask: parseGroupMask(floor.attributes.group),
        visibleInQc: Number(floor.attributes.visibleinqc ?? "0"),
      });
    }
    for (const room of childrenNamed(roomsRoot, "room")) {
      rooms.push({
        id: room.attributes.id ?? "",
        floorId: room.attributes.parent ?? "",
        name: room.attributes.txt ?? "",
        deviceGroupId: room.attributes.device_group ?? "",
        groupMask: parseGroupMask(room.attributes.group),
        visibleInQc: Number(room.attributes.visibleinqc ?? "0"),
      });
    }
  }

  const unresolvedConnects: UnresolvedConnect[] = [];
  const devices: ParsedDeviceDefinition[] = [];
  const devicesRoot = descendant(root, "devices");
  if (devicesRoot) {
    for (const device of childrenNamed(devicesRoot, "device")) {
      const definitionId = device.attributes.id ?? "";
      const connects: ParsedConnect[] = [];
      for (const connect of childrenNamed(device, "connect")) {
        const parsed = resolveConnect(definitionId, connect, tags);
        connects.push(parsed);
        if (parsed.unresolved) {
          unresolvedConnects.push(parsed.unresolved);
        }
      }
      devices.push({
        id: definitionId,
        name: displayName(device.attributes.txt ?? definitionId),
        template: device.attributes.template ?? "",
        timerKey: device.attributes.uhr,
        connects,
        parameters: childrenNamed(device, "set").map((set) => ({
          parameter: set.attributes.parameter ?? "",
          value: set.attributes.value ?? "",
          type: set.attributes.type,
        })),
      });
    }
  }

  const placements: Placement[] = [];
  const groupsRoot = descendant(root, "device_groups");
  if (groupsRoot) {
    for (const group of childrenNamed(groupsRoot, "device_group")) {
      const groupId = group.attributes.id ?? "";
      const room = rooms.find((item) => item.deviceGroupId === groupId);
      childrenNamed(group, "device").forEach((entry, index) => {
        const definitionRef = entry.attributes.id ?? "";
        const navigationRoomId = entry.attributes.roomID;
        const isNavigation = Boolean(navigationRoomId) || definitionRef === "0";
        placements.push({
          id: placementId(groupId, index, isNavigation ? "nav" : definitionRef),
          deviceId: isNavigation ? undefined : deviceId(definitionRef),
          roomId: room?.id ?? "",
          groupId,
          groupMask: parseGroupMask(entry.attributes.group),
          visibleInQc: Number(entry.attributes.visibleinqc ?? "0"),
          label: entry.attributes.text ?? "",
          navigationRoomId,
        });
      });
    }
  }

  const timers = descendants(root, "uhr").map((uhr) => ({
    id: uhr.attributes.id ?? "",
    key: uhr.attributes.key ?? "",
  }));

  const menuKoIds: string[] = [];
  for (const state of descendants(root, "state")) {
    const tag = state.attributes.tag;
    if (tag) {
      const resolved = tags.get(tag);
      if (resolved) {
        menuKoIds.push(koId(resolved.ko));
      }
    }
  }

  const pluginHints = descendants(root, "plugin")
    .map((plugin) => plugin.attributes.class ?? "")
    .filter(Boolean);

  return {
    floors,
    rooms,
    tags,
    devices,
    placements,
    unresolvedConnects,
    timers,
    menuKoIds,
    pluginHints,
  };
}

function resolveConnect(
  deviceDefinitionId: string,
  connect: XmlElement,
  tags: Map<string, ParsedTag>,
): ParsedConnect {
  const slot = connect.attributes.slot ?? "";
  const tag = connect.attributes.tag;
  const id = connect.attributes.id;
  if (tag) {
    const resolved = tags.get(tag);
    if (resolved) {
      return { slot, tag, ko: resolved.ko };
    }
    return {
      slot,
      tag,
      unresolved: {
        deviceDefinitionId,
        slot,
        rawTag: tag,
        reason: "connect.tag did not match tags/tag.id",
      },
    };
  }
  if (id) {
    return {
      slot,
      id,
      unresolved: {
        deviceDefinitionId,
        slot,
        rawId: id,
        reason: "connect uses @id instead of @tag; mapping is UNKNOWN",
      },
    };
  }
  return {
    slot,
    unresolved: {
      deviceDefinitionId,
      slot,
      reason: "connect has neither tag nor id",
    },
  };
}

function displayName(txt: string): string {
  const parts = txt.split("\\");
  return parts[parts.length - 1] || txt;
}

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

export function parsePluginXml(xml: string): PluginInstance[] {
  const root = parseXml(xml);
  const classes = new Map<string, string>();
  for (const pluginClass of descendants(root, "plugin_class")) {
    const className = pluginClass.attributes.class ?? "";
    if (className) {
      classes.set(className, pluginClass.attributes.assembly ?? "");
    }
  }
  return descendants(root, "plugin_instance").map((instance) => {
    const className = instance.attributes.class ?? "";
    return {
      className,
      assembly: classes.get(className),
      groupMask: parseGroupMask(instance.attributes.group),
      visibleInQc: Number(instance.attributes.visibleinqc ?? "0"),
      supported: false,
    };
  });
}
