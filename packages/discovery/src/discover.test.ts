import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vite-plus/test";
import { silentLogger } from "@gira-hs/model";
import { FakeHomeServer } from "@gira-hs/protocol";
import { buildProject, downloadDiscoveryFiles } from "./discover.ts";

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
    const sceneDef = project.deviceDefinitions.find((device) => device.definitionId === "105");
    expect(sceneDef?.semanticType).toBe("scene");
    expect(sceneDef?.capabilities.some((cap) => cap.kind === "scene_recall" && !cap.writable)).toBe(
      true,
    );
    const scene = project.devices.find((device) => device.definitionId === "105");
    expect(scene?.capabilities.some((cap) => cap.kind === "scene_recall" && cap.ko)).toBe(false);
  });

  it("keeps hidden and orphan devices in definitions but not in the export list", () => {
    expect(project.deviceDefinitions.some((device) => device.definitionId === "110")).toBe(true);
    expect(project.deviceDefinitions.some((device) => device.definitionId === "114")).toBe(true);
    expect(project.devices.some((device) => device.definitionId === "110")).toBe(false);
    expect(project.devices.some((device) => device.definitionId === "114")).toBe(false);
    expect(project.rooms.map((room) => room.name)).not.toContain("Hidden Room");
  });
});

describe("design resolution", () => {
  const fake = new FakeHomeServer({
    projectXml: readFileSync(
      join(root, "fixtures/projects/synthetic/qc-client-project.xml"),
      "utf8",
    ),
    templatesXml: readFileSync(
      join(root, "fixtures/projects/synthetic/client-templates.xml"),
      "utf8",
    ),
    designId: "7",
  });

  afterAll(async () => {
    await fake.stop();
  });

  it("discovers a design id other than 4 from config.xml", async () => {
    const info = await fake.start();
    const files = await downloadDiscoveryFiles(
      {
        id: "lab",
        name: "Lab",
        host: info.host,
        port: info.port,
        username: fake.username,
        password: fake.password,
        tls: { fingerprintSha256: info.fingerprint },
      },
      {
        sessionKey: fake.sessionKey,
        projectId: fake.projectId,
        userGroup: 1,
        isSystemUser: false,
        hasNormalPassword: true,
        systemPasswordPresent: false,
        systemId: "synthetic-system",
      },
      silentLogger,
    );
    expect(files.designId).toBe("7");
    expect(files.designSource).toBe("config.xml");
  });

  it("refuses to guess when several designs exist and none is pinned", async () => {
    const ambiguous = new FakeHomeServer({
      projectXml: readFileSync(
        join(root, "fixtures/projects/synthetic/qc-client-project.xml"),
        "utf8",
      ),
      templatesXml: readFileSync(
        join(root, "fixtures/projects/synthetic/client-templates.xml"),
        "utf8",
      ),
      designId: "4",
      extraDesignIds: ["2", "5", "6"],
      omitConfigXml: true,
    });
    const info = await ambiguous.start();
    try {
      await expect(
        downloadDiscoveryFiles(
          {
            id: "lab",
            name: "Lab",
            host: info.host,
            port: info.port,
            username: ambiguous.username,
            password: ambiguous.password,
            tls: { fingerprintSha256: info.fingerprint },
          },
          {
            sessionKey: ambiguous.sessionKey,
            projectId: ambiguous.projectId,
            userGroup: 1,
            isSystemUser: false,
            hasNormalPassword: true,
            systemPasswordPresent: false,
            systemId: "synthetic-system",
          },
          silentLogger,
        ),
      ).rejects.toMatchObject({
        code: "DiscoveryError",
        candidateDesignIds: ["2", "4", "5", "6"],
      });
    } finally {
      await ambiguous.stop();
    }
  });

  it("uses a pinned design when several folders exist", async () => {
    const ambiguous = new FakeHomeServer({
      projectXml: readFileSync(
        join(root, "fixtures/projects/synthetic/qc-client-project.xml"),
        "utf8",
      ),
      templatesXml: readFileSync(
        join(root, "fixtures/projects/synthetic/client-templates.xml"),
        "utf8",
      ),
      designId: "4",
      extraDesignIds: ["2", "5", "6"],
      omitConfigXml: true,
    });
    const info = await ambiguous.start();
    try {
      const files = await downloadDiscoveryFiles(
        {
          id: "lab",
          name: "Lab",
          host: info.host,
          port: info.port,
          username: ambiguous.username,
          password: ambiguous.password,
          tls: { fingerprintSha256: info.fingerprint },
          designId: "4",
        },
        {
          sessionKey: ambiguous.sessionKey,
          projectId: ambiguous.projectId,
          userGroup: 1,
          isSystemUser: false,
          hasNormalPassword: true,
          systemPasswordPresent: false,
          systemId: "synthetic-system",
        },
        silentLogger,
      );
      expect(files.designId).toBe("4");
      expect(files.designSource).toBe("cached");
    } finally {
      await ambiguous.stop();
    }
  });
});
