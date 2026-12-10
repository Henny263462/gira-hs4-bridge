import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ConnectionConfig, TlsConfig } from "@gira-hs/model";
import type { ApiKeyScope, HomeKitAdvertiser } from "@gira-hs/api-contract";
import { isTransientFsError, writeAtomicFile } from "./atomic.ts";

export const CURRENT_SCHEMA_VERSION = 2;

export interface StoredConnection {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  tls: TlsConfig;
  rest?: { enabled: boolean; clientId?: string };
  primary?: boolean;
  designId?: string;
}

export interface HomeKitPublicConfig {
  enabled: boolean;
  bridgeName: string;
  port: number;
  advertiser: HomeKitAdvertiser["id"];
  username: string;
}

export interface McpPublicConfig {
  enabled: boolean;
}

export interface PublicConfig {
  schemaVersion: number;
  connections: StoredConnection[];
  primaryId?: string;
  bind: string;
  port: number;
  homekit?: HomeKitPublicConfig;
  mcp?: McpPublicConfig;
  /** Device ids the user hid from the bridge. */
  excludedDevices?: string[];
  /** Client mode: the server instance this host forwards to. */
  instance?: { remoteUrl?: string };
}

export interface HomeKitSecrets {
  pin: string;
  setupUri?: string;
}

export interface SecretMap {
  passwords: Record<string, string>;
  restTokens: Record<string, string>;
  serviceTokens: Record<string, string>;
  apiKeyHashes: Record<string, string>;
  homekit?: HomeKitSecrets;
  /** Client mode: API key for the server instance. */
  remoteApiKey?: string;
}

export interface StoredUser {
  id: string;
  username: string;
  passwordHash: string;
  role: "admin";
  createdAt: string;
  updatedAt: string;
}

export interface AuthFile {
  users: StoredUser[];
}

export interface StoredSession {
  id: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
}

export interface SessionFile {
  sessions: StoredSession[];
}

export interface StoredApiKey {
  id: string;
  name: string;
  scopes: ApiKeyScope[];
  createdAt: string;
  lastUsedAt?: string;
  prefix: string;
}

export interface ApiKeyFile {
  keys: StoredApiKey[];
}

async function readJson<T>(path: string, fallback: T): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const raw = await readFile(path, "utf8");
      return JSON.parse(raw) as T;
    } catch (error) {
      // A writer may be replacing the file right now (Windows); try again shortly.
      if (attempt < 5 && isTransientFsError(error)) {
        await new Promise((resolve) => setTimeout(resolve, 5 * (attempt + 1)));
        continue;
      }
      return fallback;
    }
  }
}

export class ConfigStore {
  constructor(private readonly dataDir: string) {}

  path(): string {
    return join(this.dataDir, "config.json");
  }

  async load(): Promise<PublicConfig> {
    const raw = await readJson<Partial<PublicConfig>>(this.path(), {});
    return {
      schemaVersion: raw.schemaVersion ?? 1,
      connections: raw.connections ?? [],
      primaryId: raw.primaryId,
      bind: raw.bind ?? "127.0.0.1",
      port: raw.port ?? 8787,
      homekit: raw.homekit,
      mcp: raw.mcp,
      excludedDevices: raw.excludedDevices,
      instance: raw.instance,
    };
  }

  async save(config: PublicConfig): Promise<void> {
    await writeAtomicFile(this.path(), `${JSON.stringify(config, null, 2)}\n`, 0o600);
  }
}

export class SecretStore {
  constructor(private readonly dataDir: string) {}

  path(): string {
    return join(this.dataDir, "secrets.json");
  }

  async load(): Promise<SecretMap> {
    const raw = await readJson<Partial<SecretMap>>(this.path(), {});
    return {
      passwords: raw.passwords ?? {},
      restTokens: raw.restTokens ?? {},
      serviceTokens: raw.serviceTokens ?? {},
      apiKeyHashes: raw.apiKeyHashes ?? {},
      homekit: raw.homekit,
      remoteApiKey: raw.remoteApiKey,
    };
  }

  async save(secrets: SecretMap): Promise<void> {
    await writeAtomicFile(this.path(), `${JSON.stringify(secrets, null, 2)}\n`, 0o600);
  }
}

export class AuthStore {
  constructor(private readonly dataDir: string) {}

  path(): string {
    return join(this.dataDir, "auth.json");
  }

  async load(): Promise<AuthFile> {
    const raw = await readJson<Partial<AuthFile>>(this.path(), { users: [] });
    return { users: raw.users ?? [] };
  }

  async save(file: AuthFile): Promise<void> {
    await writeAtomicFile(this.path(), `${JSON.stringify(file, null, 2)}\n`, 0o600);
  }

  async list(): Promise<StoredUser[]> {
    return (await this.load()).users;
  }

  async findByUsername(username: string): Promise<StoredUser | undefined> {
    const normalized = username.trim().toLowerCase();
    return (await this.list()).find((user) => user.username.toLowerCase() === normalized);
  }

  async findById(id: string): Promise<StoredUser | undefined> {
    return (await this.list()).find((user) => user.id === id);
  }
}

export class SessionStore {
  constructor(private readonly dataDir: string) {}

  path(): string {
    return join(this.dataDir, "sessions.json");
  }

  async load(): Promise<SessionFile> {
    const raw = await readJson<Partial<SessionFile>>(this.path(), { sessions: [] });
    return { sessions: raw.sessions ?? [] };
  }

  async save(file: SessionFile): Promise<void> {
    await writeAtomicFile(this.path(), `${JSON.stringify(file, null, 2)}\n`, 0o600);
  }

  async get(id: string): Promise<StoredSession | undefined> {
    const now = Date.now();
    const session = (await this.load()).sessions.find((item) => item.id === id);
    if (!session) {
      return undefined;
    }
    if (Date.parse(session.expiresAt) <= now) {
      await this.delete(id);
      return undefined;
    }
    return session;
  }

  async put(session: StoredSession): Promise<void> {
    const file = await this.load();
    const next = file.sessions.filter(
      (item) => item.id !== session.id && Date.parse(item.expiresAt) > Date.now(),
    );
    next.push(session);
    await this.save({ sessions: next });
  }

  async delete(id: string): Promise<void> {
    const file = await this.load();
    await this.save({
      sessions: file.sessions.filter((item) => item.id !== id),
    });
  }
}

export class ApiKeyStore {
  constructor(private readonly dataDir: string) {}

  path(): string {
    return join(this.dataDir, "api-keys.json");
  }

  async load(): Promise<ApiKeyFile> {
    const raw = await readJson<Partial<ApiKeyFile>>(this.path(), { keys: [] });
    return { keys: raw.keys ?? [] };
  }

  async save(file: ApiKeyFile): Promise<void> {
    await writeAtomicFile(this.path(), `${JSON.stringify(file, null, 2)}\n`, 0o600);
  }
}

export class FileStores {
  readonly config: ConfigStore;
  readonly secrets: SecretStore;
  readonly auth: AuthStore;
  readonly sessions: SessionStore;
  readonly apiKeys: ApiKeyStore;

  constructor(dataDir: string) {
    this.config = new ConfigStore(dataDir);
    this.secrets = new SecretStore(dataDir);
    this.auth = new AuthStore(dataDir);
    this.sessions = new SessionStore(dataDir);
    this.apiKeys = new ApiKeyStore(dataDir);
  }

  async toRuntimeConfig(connection: StoredConnection): Promise<ConnectionConfig> {
    const secrets = await this.secrets.load();
    return {
      id: connection.id,
      name: connection.name,
      host: connection.host,
      port: connection.port,
      username: connection.username,
      password: secrets.passwords[connection.id] ?? "",
      tls: connection.tls,
      designId: connection.designId,
      rest: connection.rest
        ? {
            enabled: connection.rest.enabled,
            clientId: connection.rest.clientId,
            token: secrets.restTokens[connection.id],
          }
        : undefined,
    };
  }
}
