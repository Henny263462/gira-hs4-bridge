import type { AuthStatusResponse, WsEvent } from "@gira-hs/api-contract";

function csrfToken(): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith("gira_hs_csrf="));
  return match ? decodeURIComponent(match.split("=").slice(1).join("=")) : "";
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (!headers.has("Content-Type") && init?.body) {
    headers.set("Content-Type", "application/json");
  }
  const csrf = csrfToken();
  if (csrf) {
    headers.set("X-CSRF-Token", csrf);
  }
  const response = await fetch(path, {
    ...init,
    headers,
    credentials: "include",
  });
  const body = (await response.json()) as T;
  if (!response.ok) {
    throw new Error(
      (body as { error?: { message?: string } }).error?.message ?? response.statusText,
    );
  }
  return body;
}

export async function authStatus(): Promise<AuthStatusResponse> {
  return api<AuthStatusResponse>("/api/v1/auth/status");
}

export type { WsEvent };
