import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";
import { buildProject } from "./discover.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../");

describe("discovery", () => {
  const project = buildProject(
    {
      sessionKey: "synthetic-session-key",
      projectId: "synthetic-project-1",
      userGroup: 1,
      isSystemUser: false,
      hasNormalPassword: true,
      systemPasswordPresent: false,
      systemId: "synthetic-system",
    },
    {
      projectXml: readFileSync(
        join(root, "fixtures/projects/synthetic/qc-client-project.xml"),
        "utf8",
      ),
      templatesXml: readFileSync(
        join(root, "fixtures/projects/synthetic/client-templates.xml"),
        "utf8",
      ),
      pluginXml: readFileSync(join(root, "fixtures/projects/synthetic/quad-plugin.xml"), "utf8"),
      designId: "4",
    },
  );

  it("hides rooms that fail visibility", () => {
    expect(project.rooms.map((room) => room.name)).toEqual(["Lab"]);
  });

  it("deduplicates devices and keeps unknown templates", () => {
    expect(project.devices.some((device) => device.id === "hs:device:101")).toBe(true);
    expect(project.unknownTemplates).toContain("9-99_1");
    expect(project.devices.find((device) => device.definitionId === "109")?.semanticType).toBe(
      "unknown",
    );
  });

  it("keeps unresolved connects without guessing KOs", () => {
    expect(project.unresolvedConnects.length).toBeGreaterThan(0);
    const scene = project.devices.find((device) => device.definitionId === "105");
    expect(scene?.semanticType).toBe("scene");
    expect(scene?.capabilities.some((cap) => cap.kind === "scene_recall" && !cap.writable)).toBe(
      true,
    );
  });
});
