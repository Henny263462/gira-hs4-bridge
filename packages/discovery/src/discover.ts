import { deviceId, integrationCapabilities, isVisible, koId, templateFamily } from "@gira-hs/model";
import type {
  ConnectionConfig,
  Datapoint,
  Device,
  Logger,
  Project,
  QcSession,
} from "@gira-hs/model";
import { inventoryPlugins } from "@gira-hs/plugin-adapters";
import { parseClientProject, parseClientTemplates, parsePluginXml } from "@gira-hs/project-parser";
import { HsHttpClient } from "@gira-hs/protocol";
import { GiraRestClient, mergeRestIntoDevices } from "@gira-hs/rest-client";
import { applyCatalog } from "@gira-hs/template-catalog";
import { resolveDesignAndTemplates } from "./design.ts";
import type { DesignCache } from "./design.ts";

export interface DiscoveryFiles {
  projectXml: string;
  templatesXml: string;
  pluginXml?: string;
  designId?: string;
  designSource?: Project["designSource"];
}

export async function downloadDiscoveryFiles(
  config: ConnectionConfig,
  session: QcSession,
  logger: Logger,
  http = new HsHttpClient(logger),
  cache?: DesignCache,
): Promise<DiscoveryFiles> {
  const common = {
    host: config.host,
    port: config.port,
    sessionKey: session.sessionKey,
    tls: config.tls,
  };
  const project = await http.request({ ...common, path: "/quad/client/client_project.xml" });
  const projectXml = project.body.toString("utf8");
  const design = await resolveDesignAndTemplates(http, common, projectXml, logger, {
    designId: cache?.designId ?? config.designId,
    source: cache?.source ?? (config.designId ? "cached" : undefined),
  });
  const plugin = await http.request({
    ...common,
    path: "/quad/client/quad_plugin.xml",
    acceptMissing: true,
  });
  for (const optional of [
    "/quad/client/client_language.xml",
    "/quad/client/project_language.xml",
    "/quad/client/users.xml",
  ]) {
    await http.request({ ...common, path: optional, acceptMissing: true });
  }
  return {
    projectXml,
    templatesXml: design.templatesXml,
    pluginXml: plugin.status === 200 ? plugin.body.toString("utf8") : undefined,
    designId: design.designId,
    designSource: design.source,
  };
}

export function buildProject(session: QcSession, files: DiscoveryFiles): Project {
  const parsed = parseClientProject(files.projectXml);
  const templates = parseClientTemplates(files.templatesXml);
  const plugins = inventoryPlugins(files.pluginXml ? parsePluginXml(files.pluginXml) : []);

  const rooms = parsed.rooms.filter((room) =>
    isVisible(room.visibleInQc, room.groupMask, session.userGroup),
  );
  const visibleRoomIds = new Set(rooms.map((room) => room.id));
  const placements = parsed.placements.filter(
    (placement) =>
      isVisible(placement.visibleInQc, placement.groupMask, session.userGroup) &&
      (placement.roomId === "" || visibleRoomIds.has(placement.roomId)),
  );
  const visibleDeviceIds = new Set(
    placements.map((placement) => placement.deviceId).filter((id): id is string => Boolean(id)),
  );

  const deviceDefinitions: Device[] = [];
  const datapoints: Datapoint[] = [];
  const unknownTemplates: string[] = [];

  for (const definition of parsed.devices) {
    const mechanical = templates.get(definition.template);
    const catalog = applyCatalog(definition, mechanical);
    if (catalog.unknown) {
      unknownTemplates.push(definition.template);
    }
    const deviceDatapoints: Datapoint[] = definition.connects.map((connect) => {
      const slot = mechanical?.slots.get(connect.slot);
      return {
        id: connect.ko ? koId(connect.ko) : `hs:unresolved:${definition.id}:${connect.slot}`,
        ko: connect.ko ?? "",
        tagId: connect.tag,
        slot: connect.slot,
        readable: slot?.readable ?? true,
        writable: Boolean(slot?.writable && connect.ko),
        unresolved: Boolean(connect.unresolved),
        unresolvedReason: connect.unresolved?.reason,
      };
    });
    datapoints.push(...deviceDatapoints);
    const hidden = !visibleDeviceIds.has(deviceId(definition.id));
    deviceDefinitions.push({
      id: deviceId(definition.id),
      definitionId: definition.id,
      templateId: definition.template,
      templateFamily: templateFamily(definition.template),
      name: definition.name,
      datapointIds: deviceDatapoints.filter((item) => item.ko).map((item) => item.id),
      capabilities: catalog.capabilities,
      semanticType: catalog.semanticType,
      hidden,
    });
  }

  const devices = deviceDefinitions
    .filter((device) => !device.hidden)
    .map((device) => ({
      ...device,
      capabilities: integrationCapabilities(device.capabilities, datapoints),
    }));

  return {
    id: session.projectId,
    projectId: session.projectId,
    userGroup: session.userGroup,
    designId: files.designId,
    designSource: files.designSource,
    floors: parsed.floors.filter((floor) =>
      isVisible(floor.visibleInQc, floor.groupMask, session.userGroup),
    ),
    rooms,
    deviceDefinitions,
    devices,
    placements,
    datapoints,
    plugins,
    unresolvedConnects: parsed.unresolvedConnects,
    unknownTemplates: [...new Set(unknownTemplates)],
    timers: parsed.timers,
  };
}

export async function maybeMergeRest(
  config: ConnectionConfig,
  project: Project,
  logger: Logger,
): Promise<{ project: Project; restAvailable: boolean; restToken?: string }> {
  if (!config.rest?.enabled) {
    return { project, restAvailable: false };
  }
  const client = new GiraRestClient(config, logger);
  const info = await client.probe();
  if (!info.available) {
    return { project, restAvailable: false };
  }

  let token = config.rest.token;
  const clientId = config.rest.clientId ?? `gira-hs-${config.id}`;
  if (!token) {
    try {
      token = await client.registerClient(clientId);
    } catch (error) {
      logger.warn("REST client registration failed; QC discovery continues", {
        error: error instanceof Error ? error.message : "unknown",
      });
      return { project, restAvailable: true };
    }
  }

  try {
    const ui = await client.fetchUiConfig(token);
    return {
      project: {
        ...project,
        deviceDefinitions: mergeRestIntoDevices(project.deviceDefinitions, ui.functions),
        devices: mergeRestIntoDevices(project.devices, ui.functions),
      },
      restAvailable: true,
      restToken: token,
    };
  } catch (error) {
    logger.warn("REST uiconfig merge failed; QC devices kept", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return { project, restAvailable: true, restToken: token };
  }
}

export { mergeRestIntoDevices };
export { resolveDesignAndTemplates } from "./design.ts";
export type { DesignCache, DesignResolution } from "./design.ts";
