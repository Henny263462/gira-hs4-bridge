import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";
import { isVisible } from "@gira-hs/model";
import { parseClientProject, parseClientTemplates } from "./parse.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../");

describe("project parser", () => {
  const xml = readFileSync(join(root, "fixtures/projects/synthetic/qc-client-project.xml"), "utf8");
  const templatesXml = readFileSync(
    join(root, "fixtures/projects/synthetic/client-templates.xml"),
    "utf8",
  );
  const project = parseClientProject(xml);

  it("indexes tags to KOs", () => {
    expect(project.tags.get("2242")?.ko).toBe("2242");
  });

  it("parses rooms and floors", () => {
    expect(project.floors).toHaveLength(1);
    expect(project.rooms.map((room) => room.name)).toContain("Lab");
  });

  it("keeps placements separate from devices and skips room navigation", () => {
    const nav = project.placements.find((item) => item.navigationRoomId === "11");
    expect(nav?.deviceId).toBeUndefined();
    expect(project.devices.some((device) => device.id === "101")).toBe(true);
  });

  it("keeps unresolved connects", () => {
    const scene = project.unresolvedConnects.find((item) => item.slot === "scene_val");
    expect(scene?.rawId).toBe("55");
    const setpoint = project.unresolvedConnects.filter((item) => item.deviceDefinitionId === "111");
    expect(setpoint).toHaveLength(3);
  });

  it("applies visibility using the user-group bit", () => {
    const hiddenRoom = project.rooms.find((room) => room.id === "11");
    expect(hiddenRoom && isVisible(hiddenRoom.visibleInQc, hiddenRoom.groupMask, 1)).toBe(false);
    const lab = project.rooms.find((room) => room.id === "10");
    expect(lab && isVisible(lab.visibleInQc, lab.groupMask, 1)).toBe(true);
  });

  it("extracts mechanical template slots", () => {
    const templates = parseClientTemplates(templatesXml);
    const light = templates.get("1-101_1");
    expect(light?.slots.get("switch")?.writable).toBe(true);
    expect(templates.get("0-4")?.slots.get("temp_ist")?.writable).toBe(false);
    expect(templates.get("0-4")?.slots.get("temp_ist")?.readable).toBe(true);
  });
});
