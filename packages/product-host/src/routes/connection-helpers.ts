import { z } from "zod";
import { toErrorBody } from "@gira-hs/model";
import type { ConnectionConfig } from "@gira-hs/model";
import {
  formatFingerprint,
  isTlsFailure,
  probeTlsCertificate,
  UNTRUSTED_CERT_HINT,
} from "@gira-hs/protocol";
import type { StoredConnection } from "../persistence/stores.ts";

export const connectionSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().min(1),
  host: z.string().min(1),
  port: z.number().int().min(1).default(443),
  username: z.string().min(1),
  password: z.string().max(256).optional().default(""),
  tls: z
    .object({
      fingerprintSha256: z.string().optional(),
      caPem: z.string().optional(),
      useSystemCa: z.boolean().optional(),
    })
    .default({}),
  rest: z.object({ enabled: z.boolean(), clientId: z.string().optional() }).optional(),
  primary: z.boolean().optional(),
  designId: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z
      .string()
      .regex(/^[A-Za-z0-9_-]{1,16}$/)
      .optional(),
  ),
});

export type ConnectionBody = z.infer<typeof connectionSchema>;

export function storedConnection(id: string, data: ConnectionBody): StoredConnection {
  return {
    id,
    name: data.name,
    host: data.host,
    port: data.port,
    username: data.username,
    tls: data.tls,
    rest: data.rest,
    primary: data.primary,
    designId: data.designId,
  };
}

export function runtimeConfigFromBody(
  id: string,
  data: ConnectionBody,
  password: string,
): ConnectionConfig {
  return {
    id,
    name: data.name,
    host: data.host,
    port: data.port,
    username: data.username,
    password,
    tls: data.tls,
    designId: data.designId,
    rest: data.rest ? { enabled: data.rest.enabled, clientId: data.rest.clientId } : undefined,
  };
}

export async function connectionFaultBody(
  error: unknown,
  host: string,
  port: number,
): Promise<{ error: Record<string, unknown> }> {
  const body = toErrorBody(error);
  if (isTlsFailure(error) || /certificate|UNABLE_TO_VERIFY/i.test(body.error.message)) {
    try {
      const probe = await probeTlsCertificate(host, port);
      return {
        error: {
          code: "TlsError",
          message: `${UNTRUSTED_CERT_HINT} Observed fingerprint: ${formatFingerprint(probe.fingerprintSha256)}.`,
          observedFingerprintSha256: probe.fingerprintSha256,
          subject: probe.subject,
          issuer: probe.issuer,
        },
      };
    } catch {
      return { error: { code: "TlsError", message: UNTRUSTED_CERT_HINT } };
    }
  }
  return body;
}
