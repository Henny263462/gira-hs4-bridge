import type { Capability, Datapoint } from "./types.ts";

/** A capability is usable by integrations only when KO, mechanics, and datapoint line up. */
export function isUsableCapability(capability: Capability, datapoints: Datapoint[] = []): boolean {
  if (!capability.ko) {
    return false;
  }
  if (datapoints.length === 0) {
    return true;
  }
  const datapoint = datapoints.find((item) => item.ko === capability.ko);
  if (!datapoint || datapoint.unresolved) {
    return false;
  }
  return true;
}

export function isWritableCapability(
  capability: Capability,
  datapoints: Datapoint[] = [],
): boolean {
  return capability.writable && isUsableCapability(capability, datapoints);
}

export function integrationCapabilities(
  capabilities: Capability[],
  datapoints: Datapoint[] = [],
): Capability[] {
  return capabilities.filter((capability) => isUsableCapability(capability, datapoints));
}
