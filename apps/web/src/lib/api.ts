export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json");
  const response = await fetch(path, {
    ...init,
    headers,
  });
  const body = (await response.json()) as T;
  if (!response.ok) {
    throw new Error(
      (body as { error?: { message?: string } }).error?.message ?? response.statusText,
    );
  }
  return body;
}
