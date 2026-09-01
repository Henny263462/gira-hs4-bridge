import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ConnectionConfig, TlsConfig } from "@gira-hs/model";
import { writeAtomicFile } from "./atomic.ts";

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

export interface PublicConfig {
  connections: StoredConnection[];
  primaryId?: string;
  bind: string;
  port: number;
}

export interface SecretMap {
  passwords: Record<string, string>;
  restTokens: Record<string, string>;
  serviceTokens: Record<string, string>;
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

async function readJson<T>(path: string, fallback: T): Promise<T> {
  try {
    const raw = await readFile(path, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class ConfigStore {
  constructor(private readonly dataDir: string) {}

  path(): string {
    return join(this.dataDir, "config.json");
  }

  async load(): Promise<PublicConfig> {
    return readJson(this.path(), { connections: [], bind: "127.0.0.1", port: 8787 });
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

export class FileStores {
  readonly config: ConfigStore;
  readonly secrets: SecretStore;
  readonly auth: AuthStore;
  readonly sessions: SessionStore;

  constructor(dataDir: string) {
    this.config = new ConfigStore(dataDir);
    this.secrets = new SecretStore(dataDir);
    this.auth = new AuthStore(dataDir);
    this.sessions = new SessionStore(dataDir);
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
