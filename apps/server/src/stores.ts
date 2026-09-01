import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type { ConnectionConfig, TlsConfig } from "@gira-hs/model";

export interface StoredConnection {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  tls: TlsConfig;
  rest?: { enabled: boolean; clientId?: string };
  primary?: boolean;
}

export interface PublicConfig {
  connections: StoredConnection[];
  primaryId?: string;
  bind: string;
  port: number;
}

export interface SecretMap {
  passwords: Record<string, string>;
}

export class FileStores {
  constructor(private readonly dataDir: string) {}

  configPath(): string {
    return join(this.dataDir, "config.json");
  }

  secretsPath(): string {
    return join(this.dataDir, "secrets.json");
  }

  async loadConfig(): Promise<PublicConfig> {
    try {
      const raw = await readFile(this.configPath(), "utf8");
      return JSON.parse(raw) as PublicConfig;
    } catch {
      return { connections: [], bind: "127.0.0.1", port: 8787 };
    }
  }

  async saveConfig(config: PublicConfig): Promise<void> {
    await mkdir(dirname(this.configPath()), { recursive: true });
    await writeFile(this.configPath(), `${JSON.stringify(config, null, 2)}\n`, "utf8");
  }

  async loadSecrets(): Promise<SecretMap> {
    try {
      const raw = await readFile(this.secretsPath(), "utf8");
      return JSON.parse(raw) as SecretMap;
    } catch {
      return { passwords: {} };
    }
  }

  async saveSecrets(secrets: SecretMap): Promise<void> {
    await mkdir(dirname(this.secretsPath()), { recursive: true });
    await writeFile(this.secretsPath(), `${JSON.stringify(secrets, null, 2)}\n`, {
      encoding: "utf8",
      mode: 0o600,
    });
  }

  async toRuntimeConfig(connection: StoredConnection): Promise<ConnectionConfig> {
    const secrets = await this.loadSecrets();
    return {
      id: connection.id,
      name: connection.name,
      host: connection.host,
      port: connection.port,
      username: connection.username,
      password: secrets.passwords[connection.id] ?? "",
      tls: connection.tls,
      rest: connection.rest,
    };
  }
}
