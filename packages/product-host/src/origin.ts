export function isLoopbackBind(bind: string): boolean {
  return bind === "127.0.0.1" || bind === "localhost" || bind === "::1";
}

export function allowedOrigins(input: {
  hostHeader?: string;
  forwardedHost?: string;
  forwardedProto?: string;
  port: number;
  devOrigin?: string;
}): string[] {
  const origins = new Set<string>();
  if (input.devOrigin) {
    origins.add(input.devOrigin.replace(/\/$/, ""));
  }
  const hosts = [input.hostHeader, input.forwardedHost].filter((value): value is string =>
    Boolean(value),
  );
  for (const host of hosts) {
    origins.add(`http://${host}`);
    origins.add(`https://${host}`);
  }
  origins.add(`http://127.0.0.1:${input.port}`);
  origins.add(`http://localhost:${input.port}`);
  origins.add(`http://[::1]:${input.port}`);
  if (input.forwardedProto === "https" && input.forwardedHost) {
    origins.add(`https://${input.forwardedHost}`);
  }
  return [...origins];
}

export function originAllowed(origin: string | undefined, allowed: string[]): boolean {
  if (!origin) {
    return true;
  }
  return allowed.includes(origin);
}
