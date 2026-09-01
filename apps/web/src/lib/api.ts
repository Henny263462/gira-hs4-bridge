import type { AuthStatusResponse, WsEvent } from "@gira-hs/api-contract";

export class ApiError extends Error {
  readonly code?: string;
  readonly observedFingerprintSha256?: string;
  readonly subject?: string;
  readonly issuer?: string;
  readonly candidateDesignIds?: string[];

  constructor(
    message: string,
    extra?: {
      code?: string;
      observedFingerprintSha256?: string;
      subject?: string;
      issuer?: string;
      candidateDesignIds?: string[];
    },
  ) {
    super(message);
    this.name = "ApiError";
    this.code = extra?.code;
    this.observedFingerprintSha256 = extra?.observedFingerprintSha256;
    this.subject = extra?.subject;
    this.issuer = extra?.issuer;
    this.candidateDesignIds = extra?.candidateDesignIds;
  }
}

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
  const body = (await response.json()) as T & {
    error?: {
      message?: string;
      code?: string;
      observedFingerprintSha256?: string;
      subject?: string;
      issuer?: string;
      candidateDesignIds?: string[];
    };
  };
  if (!response.ok) {
    throw new ApiError(body.error?.message ?? response.statusText, {
      code: body.error?.code,
      observedFingerprintSha256: body.error?.observedFingerprintSha256,
      subject: body.error?.subject,
      issuer: body.error?.issuer,
      candidateDesignIds: body.error?.candidateDesignIds,
    });
  }
  return body;
}

export async function authStatus(): Promise<AuthStatusResponse> {
  return api<AuthStatusResponse>("/api/v1/auth/status");
}

export type { WsEvent };
