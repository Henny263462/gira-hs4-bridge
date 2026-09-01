const SENSITIVE_KEY_PATTERN =
  /password|authorization|sessionkey|session_key|token|secret|systempassword|credential/i;

const SENSITIVE_QUERY_PARAMS = new Set(["token", "sessionkey", "session"]);

export function redactValue(value: string): string {
  if (value.length <= 4) {
    return "[redacted]";
  }
  return `${value.slice(0, 2)}…[redacted]`;
}

export function redactRecord(input: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      out[key] = typeof value === "string" ? redactValue(value) : "[redacted]";
      continue;
    }
    if (typeof value === "string") {
      out[key] = redactUrl(value);
      continue;
    }
    if (value && typeof value === "object" && !Array.isArray(value)) {
      out[key] = redactRecord(value as Record<string, unknown>);
      continue;
    }
    out[key] = value;
  }
  return out;
}

export function redactUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (!url.includes("=") && url.includes("?")) {
      return `${parsed.origin}${parsed.pathname}?[redacted]`;
    }
    for (const key of parsed.searchParams.keys()) {
      if (
        SENSITIVE_QUERY_PARAMS.has(key.toLowerCase()) ||
        SENSITIVE_KEY_PATTERN.test(key) ||
        !url.includes("=")
      ) {
        parsed.searchParams.set(key, "redacted");
      }
    }
    if (parsed.search === "" && url.includes("?")) {
      return `${parsed.origin}${parsed.pathname}?[redacted]`;
    }
    return parsed.toString();
  } catch {
    if (url.includes("?")) {
      const [path] = url.split("?");
      return `${path}?[redacted]`;
    }
    return url;
  }
}

export function redactQcFields(type: number, fields: string[]): string[] {
  if (type !== 93) {
    return fields;
  }
  return fields.map((field, index) => {
    // sessionKey, systemPassword
    if (index === 0 || index === 5) {
      return field ? redactValue(field) : field;
    }
    return field;
  });
}
