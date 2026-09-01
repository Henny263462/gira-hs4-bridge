import type { Device, KoValue } from "@gira-hs/model";
import type {
  DeviceCapabilityDto,
  DeviceDto,
  DeviceStateDto,
  FloorDto,
  RoomDto,
} from "@gira-hs/api-contract";
import type { GiraRuntime } from "@gira-hs/runtime";

export function toRoomDto(runtime: GiraRuntime | undefined): RoomDto[] {
  return (runtime?.rooms ?? []).map((room) => ({
    id: room.id,
    name: room.name,
    floorId: room.floorId,
  }));
}

export function toFloorDto(runtime: GiraRuntime | undefined): FloorDto[] {
  return (runtime?.project?.floors ?? []).map((floor) => ({
    id: floor.uid,
    name: floor.name,
  }));
}

export function toCapabilityDto(capability: Device["capabilities"][number]): DeviceCapabilityDto {
  return {
    id: capability.id,
    kind: capability.kind,
    writable: capability.writable,
    slot: capability.slot,
    ko: capability.ko,
  };
}

export function roomIdsFor(runtime: GiraRuntime | undefined, deviceId: string): string[] {
  return (
    runtime?.project?.placements
      .filter((item) => item.deviceId === deviceId)
      .map((item) => item.roomId) ?? []
  );
}

export function toDeviceDto(runtime: GiraRuntime | undefined, device: Device): DeviceDto {
  return {
    id: device.id,
    name: device.name,
    templateId: device.templateId,
    semanticType: device.semanticType,
    roomIds: roomIdsFor(runtime, device.id),
    capabilities: device.capabilities.map(toCapabilityDto),
  };
}

export function capabilityState(runtime: GiraRuntime, device: Device): Record<string, KoValue> {
  const values: Record<string, KoValue> = {};
  for (const capability of device.capabilities) {
    if (!capability.ko) {
      continue;
    }
    const value = runtime.getKoValue(capability.ko);
    if (value === undefined) {
      continue;
    }
    values[capability.id] = value;
    values[capability.kind] = value;
  }
  return values;
}

export function toDeviceStateDto(runtime: GiraRuntime, device: Device): DeviceStateDto {
  return {
    deviceId: device.id,
    values: capabilityState(runtime, device),
  };
}

export function findCapabilityByKo(
  runtime: GiraRuntime | undefined,
  ko: string,
): { device: Device; capability: Device["capabilities"][number] } | undefined {
  if (!runtime) {
    return undefined;
  }
  for (const device of runtime.devices) {
    const capability = device.capabilities.find((item) => item.ko === ko);
    if (capability) {
      return { device, capability };
    }
  }
  return undefined;
}
