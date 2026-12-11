import type { ConnectionStatus, Diagnostics, Project, QcSession } from "@gira-hs/model";

export interface DiagnosticsSource {
  status: ConnectionStatus;
  homeserverVersion: string | undefined;
  session: QcSession | undefined;
  project: Project | undefined;
  restAvailable: boolean;
  scanGeneration: number;
  lastScanAt: string | undefined;
  lastReconnectAt: string | undefined;
  lastError: string | undefined;
}

export function buildDiagnostics(source: DiagnosticsSource): Diagnostics {
  const { project, session } = source;
  return {
    status: source.status,
    homeserverVersion: source.homeserverVersion,
    projectId: session?.projectId,
    userGroup: session?.userGroup,
    designId: project?.designId,
    designSource: project?.designSource,
    roomCount: project?.rooms.length ?? 0,
    deviceCount: project?.devices.length ?? 0,
    hiddenDeviceCount: (project?.deviceDefinitions.length ?? 0) - (project?.devices.length ?? 0),
    datapointCount: project?.datapoints.length ?? 0,
    unknownTemplateCount: project?.unknownTemplates.length ?? 0,
    unresolvedConnectCount: project?.unresolvedConnects.length ?? 0,
    pluginInstanceCount: project?.plugins.length ?? 0,
    restAvailable: source.restAvailable,
    scanGeneration: source.scanGeneration,
    lastScanAt: source.lastScanAt,
    lastReconnectAt: source.lastReconnectAt,
    lastError: source.lastError,
  };
}
