import type { Context } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { lookupApiKey, touchApiKey } from "../persistence/api-keys.ts";
import type { FileStores, StoredUser } from "../persistence/stores.ts";
import { randomToken } from "./passwords.ts";
import type { AuthPrincipal } from "./principal.ts";

export const SESSION_COOKIE = "gira_hs_session";
export const CSRF_COOKIE = "gira_hs_csrf";
export const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export function parseCookieHeader(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) {
    return out;
  }
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name) {
      out[name] = decodeURIComponent(rest.join("="));
    }
  }
  return out;
}

function isLoopbackAddress(address: string): boolean {
  return address === "::1" || address.startsWith("127.") || address.startsWith("::ffff:127.");
}

export function isLocalRequest(c: Context, trustProxy: boolean): boolean {
  if (trustProxy) {
    const forwarded = c.req.header("x-forwarded-for")?.split(",")[0]?.trim();
    if (forwarded) return isLoopbackAddress(forwarded);
  }
  const env = c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined;
  const address = env?.incoming?.socket?.remoteAddress;
  return address === undefined || isLoopbackAddress(address);
}

function cookieSecure(c: Context, trustProxy: boolean): boolean {
  if (new URL(c.req.url).protocol === "https:") {
    return true;
  }
  return trustProxy && c.req.header("x-forwarded-proto") === "https";
}

export function ensureCsrfCookie(c: Context, trustProxy: boolean): void {
  if (!getCookie(c, CSRF_COOKIE)) {
    setCookie(c, CSRF_COOKIE, randomToken(24), {
      path: "/",
      httpOnly: false,
      sameSite: "Lax",
      secure: cookieSecure(c, trustProxy),
    });
  }
}

export async function authenticate(c: Context, stores: FileStores): Promise<AuthPrincipal | null> {
  const bearer = c.req.header("authorization");
  if (bearer?.startsWith("Bearer ")) {
    const token = bearer.slice("Bearer ".length).trim();
    const hashed = await lookupApiKey(stores, token);
    if (hashed) {
      void touchApiKey(stores, hashed.id);
      return { kind: "service", tokenId: hashed.id, scopes: hashed.scopes };
    }
    const secrets = await stores.secrets.load();
    const tokenId = Object.entries(secrets.serviceTokens).find(([, value]) => value === token)?.[0];
    if (tokenId) {
      return { kind: "service", tokenId, scopes: ["admin"] };
    }
  }
  const sid = getCookie(c, SESSION_COOKIE);
  if (!sid) {
    return null;
  }
  const session = await stores.sessions.get(sid);
  if (!session) {
    return null;
  }
  const user = await stores.auth.findById(session.userId);
  if (!user) {
    return null;
  }
  return { kind: "session", userId: user.id, username: user.username, role: user.role };
}

export async function issueSession(
  c: Context,
  stores: FileStores,
  user: StoredUser,
  trustProxy: boolean,
): Promise<void> {
  const id = randomToken(32);
  const now = new Date();
  await stores.sessions.put({
    id,
    userId: user.id,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + SESSION_TTL_MS).toISOString(),
  });
  setCookie(c, SESSION_COOKIE, id, {
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
    secure: cookieSecure(c, trustProxy),
  });
}
