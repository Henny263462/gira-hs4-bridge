export { GiraProductHost, resolveWebDir } from "./host.ts";
export { LogBuffer, teeLogger } from "./log-buffer.ts";
export type { GiraProductHostOptions } from "./host.ts";
export { createApp, SetupGate, SESSION_COOKIE, CSRF_COOKIE, parseCookieHeader } from "./app.ts";
export type { AppOptions } from "./app.ts";
export type { AuthPrincipal } from "./auth/principal.ts";
export {
  FileStores,
  ConfigStore,
  SecretStore,
  AuthStore,
  SessionStore,
  ApiKeyStore,
  CURRENT_SCHEMA_VERSION,
} from "./persistence/stores.ts";
export type {
  StoredConnection,
  PublicConfig,
  StoredUser,
  StoredApiKey,
} from "./persistence/stores.ts";
export {
  migrateStores,
  generateHomeKitPin,
  generateBridgeUsername,
} from "./persistence/migrate.ts";
export { hashApiKey, createApiKey, lookupApiKey, revokeApiKey } from "./persistence/api-keys.ts";
export { IntegrationRegistry } from "./integrations/registry.ts";
export type {
  EmbeddedIntegration,
  RegisteredIntegration,
  IntegrationAdapter,
} from "./integrations/registry.ts";
export { BridgeManager } from "./bridge.ts";
export { ActivityLog, ACTIVITY_KINDS } from "./activity.ts";
export { resolveStaticFile } from "./static.ts";
export { hashPassword, verifyPassword } from "./auth/passwords.ts";
export { authorizeUpgrade } from "./ws.ts";
export {
  InstanceControl,
  probeRemote,
  normalizeRemoteUrl,
  type InstanceMode,
  type RemoteSettings,
  type RemoteTarget,
  type RemoteProbe,
} from "./instance.ts";
export { PlatformBridgeSource } from "./platform-source.ts";
