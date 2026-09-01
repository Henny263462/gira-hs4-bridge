import { createHash, timingSafeEqual } from "node:crypto";
import type { ApiKeyScope } from "@gira-hs/api-contract";
import { randomToken } from "../auth/passwords.ts";
import type { FileStores, StoredApiKey } from "./stores.ts";

export function hashApiKey(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function generateApiKeyToken(): { token: string; prefix: string } {
  const token = `gira_${randomToken(32)}`;
  return { token, prefix: `${token.slice(0, 12)}` };
}

export function tokenPrefix(token: string): string {
  return token.startsWith("gira_") ? token.slice(0, 12) : token.slice(0, 8);
}

function hashesEqual(left: string, right: string): boolean {
  const a = Buffer.from(left, "utf8");
  const b = Buffer.from(right, "utf8");
  if (a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

export async function lookupApiKey(
  stores: FileStores,
  token: string,
): Promise<{ id: string; scopes: ApiKeyScope[] } | undefined> {
  if (!token) {
    return undefined;
  }
  const digest = hashApiKey(token);
  const secrets = await stores.secrets.load();
  const match = Object.entries(secrets.apiKeyHashes).find(([, stored]) =>
    hashesEqual(stored, digest),
  );
  if (!match) {
    return undefined;
  }
  const [id] = match;
  const meta = (await stores.apiKeys.load()).keys.find((item) => item.id === id);
  if (!meta) {
    return undefined;
  }
  return { id, scopes: meta.scopes };
}

export async function touchApiKey(stores: FileStores, id: string): Promise<void> {
  const file = await stores.apiKeys.load();
  const existing = file.keys.find((item) => item.id === id);
  if (!existing) {
    return;
  }
  const last = existing.lastUsedAt ? Date.parse(existing.lastUsedAt) : 0;
  if (Date.now() - last < 60_000) {
    return;
  }
  await stores.apiKeys.save({
    keys: file.keys.map((item) =>
      item.id === id ? { ...item, lastUsedAt: new Date().toISOString() } : item,
    ),
  });
}

export async function createApiKey(
  stores: FileStores,
  input: { name: string; scopes: ApiKeyScope[] },
): Promise<{ token: string; metadata: StoredApiKey }> {
  const { token, prefix } = generateApiKeyToken();
  const metadata: StoredApiKey = {
    id: crypto.randomUUID(),
    name: input.name.trim() || "API key",
    scopes: input.scopes,
    createdAt: new Date().toISOString(),
    prefix,
  };
  const secrets = await stores.secrets.load();
  secrets.apiKeyHashes[metadata.id] = hashApiKey(token);
  await stores.secrets.save(secrets);
  const file = await stores.apiKeys.load();
  file.keys.push(metadata);
  await stores.apiKeys.save(file);
  return { token, metadata };
}

export async function updateApiKey(
  stores: FileStores,
  id: string,
  patch: { name?: string; scopes?: ApiKeyScope[] },
): Promise<StoredApiKey | undefined> {
  const file = await stores.apiKeys.load();
  const existing = file.keys.find((item) => item.id === id);
  if (!existing) {
    return undefined;
  }
  const next: StoredApiKey = {
    ...existing,
    name: patch.name?.trim() || existing.name,
    scopes: patch.scopes ?? existing.scopes,
  };
  await stores.apiKeys.save({
    keys: file.keys.map((item) => (item.id === id ? next : item)),
  });
  return next;
}

export async function revokeApiKey(stores: FileStores, id: string): Promise<boolean> {
  const file = await stores.apiKeys.load();
  if (!file.keys.some((item) => item.id === id)) {
    return false;
  }
  const secrets = await stores.secrets.load();
  delete secrets.apiKeyHashes[id];
  await stores.secrets.save(secrets);
  await stores.apiKeys.save({ keys: file.keys.filter((item) => item.id !== id) });
  return true;
}

export function toApiKeyMetadata(item: StoredApiKey) {
  return {
    id: item.id,
    name: item.name,
    scopes: item.scopes,
    createdAt: item.createdAt,
    lastUsedAt: item.lastUsedAt,
    prefix: item.prefix,
  };
}
