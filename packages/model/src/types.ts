export type SemanticType =
  | "light"
  | "dimmer"
  | "cover"
  | "blind"
  | "thermostat"
  | "scene"
  | "switch"
  | "binary"
  | "sensor"
  | "contact"
  | "window"
  | "button"
  | "numeric"
  | "setpoint"
  | "status"
  | "pin"
  | "visual"
  | "unsupported"
  | "unknown";

export type CapabilityKind =
  | "on"
  | "brightness"
  | "position"
  | "tilt"
  | "target_temperature"
  | "current_temperature"
  | "scene_recall"
  | "scene_learn"
  | "contact"
  | "binary"
  | "numeric"
  | "momentary"
  | "pin"
  | "generic";

export type CapabilityOperation =
  | "set"
  | "toggle"
  | "step"
  | "momentary"
  | "numeric"
  | "recall"
  | "learn";

export type ConnectionStatus =
  | "disconnected"
  | "connecting"
  | "authenticating"
  | "session"
  | "loading_project"
  | "scanning"
  | "ready"
  | "reconnecting"
  | "error";

export type LogLevel = "error" | "warn" | "info" | "debug" | "trace";

export interface ConnectionConfig {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  password: string;
  tls: TlsConfig;
  rest?: RestConfig;
  /** Pinned QuadClient design folder, e.g. "4" for /quad/client/design_4/. */
  designId?: string;
}

export interface TlsConfig {
  fingerprintSha256?: string;
  caPem?: string;
  useSystemCa?: boolean;
}

export interface RestConfig {
  enabled: boolean;
  clientId?: string;
  token?: string;
}

export interface Floor {
  uid: string;
  parent: string;
  name: string;
  groupMask: bigint;
  visibleInQc: number;
}

export interface Room {
  id: string;
  floorId: string;
  name: string;
  deviceGroupId: string;
  groupMask: bigint;
  visibleInQc: number;
}

export interface Datapoint {
  id: string;
  ko: string;
  tagId?: string;
  slot: string;
  readable: boolean;
  writable: boolean;
  isStringDefault?: boolean;
  unresolved?: boolean;
  unresolvedReason?: string;
}

export interface Capability {
  id: string;
  kind: CapabilityKind;
  slot: string;
  ko?: string;
  operations: CapabilityOperation[];
  writable: boolean;
}

export interface Device {
  id: string;
  definitionId: string;
  templateId: string;
  templateFamily: string;
  name: string;
  datapointIds: string[];
  capabilities: Capability[];
  semanticType: SemanticType;
  restFunctionId?: string;
  restDisagrees?: boolean;
  hidden?: boolean;
}

export interface Placement {
  id: string;
  deviceId?: string;
  roomId: string;
  groupId: string;
  groupMask: bigint;
  visibleInQc: number;
  label: string;
  navigationRoomId?: string;
}

export interface PluginInstance {
  className: string;
  assembly?: string;
  groupMask: bigint;
  visibleInQc: number;
  supported: boolean;
}

export interface UnresolvedConnect {
  deviceDefinitionId: string;
  slot: string;
  rawTag?: string;
  rawId?: string;
  reason: string;
}

export interface DeviceState {
  deviceId: string;
  values: Record<string, string | number>;
  updatedAt: string;
}

export type DesignSource = "config.xml" | "project.xml" | "probe" | "cached" | "unknown";

export interface Project {
  id: string;
  projectId: string;
  userGroup: number;
  designId?: string;
  designSource?: DesignSource;
  floors: Floor[];
  rooms: Room[];
  /** All parsed device definitions, including hidden/orphan devices. */
  deviceDefinitions: Device[];
  /** Visible devices for integrations (at least one visible placement). */
  devices: Device[];
  placements: Placement[];
  datapoints: Datapoint[];
  plugins: PluginInstance[];
  unresolvedConnects: UnresolvedConnect[];
  unknownTemplates: string[];
  timers: Array<{ id: string; key: string }>;
}

export interface Diagnostics {
  status: ConnectionStatus;
  homeserverVersion?: string;
  projectId?: string;
  userGroup?: number;
  designId?: string;
  designSource?: DesignSource;
  roomCount: number;
  deviceCount: number;
  hiddenDeviceCount: number;
  datapointCount: number;
  unknownTemplateCount: number;
  unresolvedConnectCount: number;
  pluginInstanceCount: number;
  restAvailable: boolean;
  scanGeneration?: number;
  lastScanAt?: string;
  lastReconnectAt?: string;
  lastError?: string;
}

export interface QcSession {
  sessionKey: string;
  projectId: string;
  userGroup: number;
  isSystemUser: boolean;
  hasNormalPassword: boolean;
  systemPasswordPresent: boolean;
  systemId: string;
  extraField?: string;
}

export type KoValue = number | string;

export interface StateSnapshot {
  values: Record<string, KoValue>;
  scanned: boolean;
}
