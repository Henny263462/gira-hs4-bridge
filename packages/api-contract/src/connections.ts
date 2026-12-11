import type { ConnectionStatus, DesignSource } from "@gira-hs/model";

export interface ConnectionDto {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  tls: { fingerprintSha256?: string; useSystemCa?: boolean };
  rest?: { enabled: boolean; clientId?: string };
  primary?: boolean;
  designId?: string;
}

export interface ConnectionWriteBody {
  id?: string;
  name: string;
  host: string;
  port?: number;
  username: string;
  password: string;
  tls?: { fingerprintSha256?: string; caPem?: string; useSystemCa?: boolean };
  rest?: { enabled: boolean; clientId?: string };
  primary?: boolean;
  designId?: string;
}

export interface ConnectionTestResponse {
  ok: true;
  status: ConnectionStatus;
  designId?: string;
  designSource?: DesignSource;
  projectId?: string;
  deviceCount: number;
  roomCount: number;
}

export interface TlsProbeBody {
  host: string;
  port?: number;
}

export interface TlsProbeResponse {
  fingerprintSha256: string;
  subject: string;
  issuer: string;
  validFrom: string;
  validTo: string;
  authorized: boolean;
}
