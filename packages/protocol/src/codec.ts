import { ProtocolError } from "@gira-hs/model";
import type { QcSession } from "@gira-hs/model";

export const QC_TYPE = {
  VALUE: 1,
  SCAN_VALUE: 2,
  TIMER_HEADER: 10,
  TIMER_EVENT: 11,
  TIMER_ACTIVE: 12,
  TIMER_EVENT_CHANGE: 13,
  SEQUENCE: 20,
  SCENE: 21,
  TIME_PING: 80,
  HS_TIME: 81,
  SESSION: 93,
  SCAN_REQUEST: 94,
  SCAN_COMPLETE: 95,
  PASSWORD_RESULT: 96,
  USER_DATA_CHANGED: 97,
  IGNORED: 99,
} as const;

export type QcType = number;

export interface QcEnvelope {
  type: number;
  fields: string[];
  raw: string;
}

export interface QcValueMessage {
  type: 1 | 2;
  ko: string;
  value: string | number;
  isString: boolean;
}

export interface QcTimerHeader {
  type: 10;
  timerKey: string;
  active: string;
}

export interface QcTimerEvent {
  type: 11;
  timerKey: string;
  eventId: string;
  binaryData: string;
}

export interface QcTimerActive {
  type: 12;
  timerKey: string;
  active: string;
}

export interface QcTimerEventChange {
  type: 13;
  operation: string;
  timerKey: string;
  eventId: string;
  binaryData: string;
}

export interface QcHsTime {
  type: 81;
  stamp: string;
}

export type QcDecoded =
  | QcValueMessage
  | QcTimerHeader
  | QcTimerEvent
  | QcTimerActive
  | QcTimerEventChange
  | QcHsTime
  | { type: 80 }
  | { type: 93; session: QcSession }
  | { type: 94 }
  | { type: 95 }
  | { type: 99 }
  | { type: number; fields: string[]; unknown: true };

export function encodeFrame(type: number, fields: string[] = []): Buffer {
  if (fields.length === 0) {
    return Buffer.from(String(type), "utf8");
  }
  return Buffer.from([String(type), ...fields].join("|"), "utf8");
}

export function encodeScanRequest(): Buffer {
  return Buffer.from("94||", "utf8");
}

export function encodeTimePing(): Buffer {
  return Buffer.from("80||", "utf8");
}

export function encodeWrite(ko: string, value: string | number): Buffer {
  return encodeFrame(QC_TYPE.VALUE, [ko, String(value)]);
}

export function decodeFrame(data: Buffer): QcEnvelope {
  const raw = data.toString("utf8");
  if (raw.length === 0) {
    throw new ProtocolError("Empty QC frame");
  }
  const parts = raw.split("|");
  const type = Number(parts[0]);
  if (!Number.isInteger(type)) {
    throw new ProtocolError("QC frame type is not an integer");
  }
  return { type, fields: parts.slice(1), raw };
}

export function parseNumericOrText(
  value: string,
  isStringFlag: string | undefined,
): { value: string | number; isString: boolean } {
  const isString = isStringFlag !== undefined && isStringFlag !== "0";
  if (!isString) {
    const numeric = Number(value);
    if (Number.isFinite(numeric)) {
      return { value: numeric, isString: false };
    }
  }
  return { value, isString: true };
}

export function decodeMessage(envelope: QcEnvelope): QcDecoded {
  const { type, fields } = envelope;
  switch (type) {
    case QC_TYPE.VALUE:
    case QC_TYPE.SCAN_VALUE: {
      const ko = fields[0] ?? "";
      const parsed = parseNumericOrText(fields[1] ?? "", fields[2]);
      return { type, ko, ...parsed };
    }
    case QC_TYPE.TIMER_HEADER:
      return { type: 10, timerKey: fields[0] ?? "", active: fields[1] ?? "" };
    case QC_TYPE.TIMER_EVENT:
      return {
        type: 11,
        timerKey: fields[0] ?? "",
        eventId: fields[1] ?? "",
        binaryData: fields[2] ?? "",
      };
    case QC_TYPE.TIMER_ACTIVE:
      return { type: 12, timerKey: fields[0] ?? "", active: fields[1] ?? "" };
    case QC_TYPE.TIMER_EVENT_CHANGE:
      return {
        type: 13,
        operation: fields[0] ?? "",
        timerKey: fields[1] ?? "",
        eventId: fields[2] ?? "",
        binaryData: fields[3] ?? "",
      };
    case QC_TYPE.TIME_PING:
      return { type: 80 };
    case QC_TYPE.HS_TIME:
      return { type: 81, stamp: fields[0] ?? "" };
    case QC_TYPE.SESSION:
      return { type: 93, session: decodeSession(fields) };
    case QC_TYPE.SCAN_REQUEST:
      return { type: 94 };
    case QC_TYPE.SCAN_COMPLETE:
      return { type: 95 };
    case QC_TYPE.IGNORED:
      return { type: 99 };
    default:
      return { type, fields, unknown: true };
  }
}

export function decodeSession(fields: string[]): QcSession {
  return {
    sessionKey: fields[0] ?? "",
    projectId: fields[1] ?? "",
    userGroup: Number(fields[2] ?? "0") || 0,
    isSystemUser: fields[3] === "1",
    hasNormalPassword: fields[4] === "1",
    systemPasswordPresent: Boolean(fields[5]),
    systemId: fields[6] ?? "",
    extraField: fields[7],
  };
}
