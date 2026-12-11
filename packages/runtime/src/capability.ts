import {
  isWritableCapability,
  UnsupportedCapabilityError,
  WriteRejectedError,
} from "@gira-hs/model";
import type { Capability, Datapoint, Device } from "@gira-hs/model";

export function resolveWritableCapability(
  devices: Device[],
  datapoints: Datapoint[],
  deviceId: string,
  capabilityId: string,
): { capability: Capability; ko: string } {
  const device = devices.find((item) => item.id === deviceId);
  if (!device) {
    throw new UnsupportedCapabilityError(`Unknown device ${deviceId}`);
  }
  const capability = device.capabilities.find(
    (item) => item.id === capabilityId || item.kind === capabilityId,
  );
  if (!capability) {
    throw new UnsupportedCapabilityError(`Capability ${capabilityId} is not on ${deviceId}`);
  }
  if (!isWritableCapability(capability, datapoints)) {
    throw new WriteRejectedError(`Capability ${capability.id} is not writable`);
  }
  const ko = capability.ko;
  if (!ko) {
    throw new WriteRejectedError(`Capability ${capability.id} has no KO`);
  }
  return { capability, ko };
}

export function encodeCapabilityValue(
  capability: Capability,
  value: string | number | boolean,
): string | number {
  if (typeof value === "boolean") {
    return value ? 1 : 0;
  }
  if (capability.kind === "on" || capability.kind === "binary") {
    if (value === "true" || value === "on") return 1;
    if (value === "false" || value === "off") return 0;
  }
  return value;
}
