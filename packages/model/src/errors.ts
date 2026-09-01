export type ErrorCode =
  | "ConnectionError"
  | "AuthenticationError"
  | "TlsError"
  | "ProtocolError"
  | "ProjectDownloadError"
  | "ProjectParseError"
  | "DiscoveryError"
  | "UnsupportedCapabilityError"
  | "WriteRejectedError";

export class GiraError extends Error {
  readonly code: ErrorCode;
  readonly retryable: boolean;

  constructor(
    code: ErrorCode,
    message: string,
    options?: { cause?: unknown; retryable?: boolean },
  ) {
    super(message, { cause: options?.cause });
    this.name = code;
    this.code = code;
    this.retryable = options?.retryable ?? false;
  }
}

export class ConnectionError extends GiraError {
  constructor(message: string, options?: { cause?: unknown; retryable?: boolean }) {
    super("ConnectionError", message, { ...options, retryable: options?.retryable ?? true });
  }
}

export class AuthenticationError extends GiraError {
  constructor(message: string, options?: { cause?: unknown }) {
    super("AuthenticationError", message, { ...options, retryable: false });
  }
}

export class TlsError extends GiraError {
  constructor(message: string, options?: { cause?: unknown }) {
    super("TlsError", message, { ...options, retryable: false });
  }
}

export class ProtocolError extends GiraError {
  constructor(message: string, options?: { cause?: unknown; retryable?: boolean }) {
    super("ProtocolError", message, options);
  }
}

export class ProjectDownloadError extends GiraError {
  constructor(message: string, options?: { cause?: unknown; retryable?: boolean }) {
    super("ProjectDownloadError", message, { ...options, retryable: options?.retryable ?? true });
  }
}

export class ProjectParseError extends GiraError {
  constructor(message: string, options?: { cause?: unknown }) {
    super("ProjectParseError", message, { ...options, retryable: false });
  }
}

export class DiscoveryError extends GiraError {
  readonly candidateDesignIds?: string[];

  constructor(
    message: string,
    options?: { cause?: unknown; retryable?: boolean; candidateDesignIds?: string[] },
  ) {
    super("DiscoveryError", message, options);
    this.candidateDesignIds = options?.candidateDesignIds;
  }
}

export class UnsupportedCapabilityError extends GiraError {
  constructor(message: string, options?: { cause?: unknown }) {
    super("UnsupportedCapabilityError", message, { ...options, retryable: false });
  }
}

export class WriteRejectedError extends GiraError {
  constructor(message: string, options?: { cause?: unknown }) {
    super("WriteRejectedError", message, { ...options, retryable: false });
  }
}

export function isGiraError(value: unknown): value is GiraError {
  return value instanceof GiraError;
}

export function toErrorBody(error: unknown): {
  error: { code: string; message: string; candidateDesignIds?: string[] };
} {
  if (error instanceof DiscoveryError) {
    return {
      error: {
        code: error.code,
        message: error.message,
        ...(error.candidateDesignIds?.length
          ? { candidateDesignIds: error.candidateDesignIds }
          : {}),
      },
    };
  }
  if (error instanceof GiraError) {
    return { error: { code: error.code, message: error.message } };
  }
  if (error instanceof Error) {
    return { error: { code: "ConnectionError", message: error.message } };
  }
  return { error: { code: "ConnectionError", message: "Unknown error" } };
}
