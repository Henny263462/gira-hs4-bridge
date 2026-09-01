import { deviceId, isVisible, koId, templateFamily } from "@gira-hs/model";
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

export interface DiscoveryFiles {
  projectXml: string;
  templatesXml: string;
  pluginXml?: string;
  designId?: string;
}

export async function downloadDiscoveryFiles(
  config: ConnectionConfig,
  session: QcSession,
  logger: Logger,
  http = new HsHttpClient(logger),
): Promise<DiscoveryFiles> {
  const common = {
    host: config.host,
    port: config.port,
    sessionKey: session.sessionKey,
    tls: config.tls,
  };
  const project = await http.request({ ...common, path: "/quad/client/client_project.xml" });
  const designId = "4";
  const templates = await http.request({
    ...common,
    path: `/quad/client/design_${designId}/client_templates.xml`,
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
    projectXml: project.body.toString("utf8"),
    templatesXml: templates.body.toString("utf8"),
    pluginXml: plugin.status === 200 ? plugin.body.toString("utf8") : undefined,
    designId,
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

  const devices: Device[] = [];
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
    devices.push({
      id: deviceId(definition.id),
      definitionId: definition.id,
      templateId: definition.template,
      templateFamily: templateFamily(definition.template),
      name: definition.name,
      datapointIds: deviceDatapoints.filter((item) => item.ko).map((item) => item.id),
      capabilities: catalog.capabilities,
      semanticType: catalog.semanticType,
    });
  }

  return {
    id: session.projectId,
    projectId: session.projectId,
    userGroup: session.userGroup,
    designId: files.designId,
    floors: parsed.floors.filter((floor) =>
      isVisible(floor.visibleInQc, floor.groupMask, session.userGroup),
    ),
    rooms,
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
): Promise<{ project: Project; restAvailable: boolean }> {
  if (!config.rest?.enabled) {
    return { project, restAvailable: false };
  }
  const client = new GiraRestClient(config, logger);
  const info = await client.probe();
  if (!info.available) {
    return { project, restAvailable: false };
  }
  return { project, restAvailable: true };
}

export { mergeRestIntoDevices };
