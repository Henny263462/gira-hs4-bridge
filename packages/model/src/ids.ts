export function deviceId(definitionId: string): string {
  return `hs:device:${definitionId}`;
}

export function koId(ko: string): string {
  return `hs:ko:${ko}`;
}

export function placementId(groupId: string, index: number, definitionId: string): string {
  return `hs:placement:${groupId}:${index}:${definitionId || "nav"}`;
}

export function restFunctionId(uid: string): string {
  return `rest:fn:${uid}`;
}

export function restDatapointId(uid: string): string {
  return `rest:dp:${uid}`;
}

export function parseDeviceId(id: string): string | undefined {
  return id.startsWith("hs:device:") ? id.slice("hs:device:".length) : undefined;
}

export function parseKoId(id: string): string | undefined {
  return id.startsWith("hs:ko:") ? id.slice("hs:ko:".length) : undefined;
}
