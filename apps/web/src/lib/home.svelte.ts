import type { RoomDto } from "@gira-hs/api-contract";
import { api } from "./api.ts";
import { connectEvents } from "./ws.ts";
import { patchState, type DeviceCapability, type DeviceWithState } from "./deviceState.ts";

export interface FloorDto {
  id: string;
  name: string;
}

type Value = string | number;

/** Shared, live view of the home (devices, rooms, floors) used by every page. */
export const home = $state({
  /** Devices in use. Hidden devices are kept separately in `hidden`. */
  devices: [] as DeviceWithState[],
  /** Devices the user hid (excluded from HomeKit, API and integrations). */
  hidden: [] as DeviceWithState[],
  rooms: [] as RoomDto[],
  floors: [] as FloorDto[],
  loaded: false,
  error: "",
  /** `${deviceId}|${capabilityId}` of writes in flight. */
  pending: {} as Record<string, boolean>,
  writeError: "",
  /** Short confirmation with an optional undo action, shown as a toast. */
  notice: null as null | { text: string; undo?: () => void; id: number },
});

type ListedDevice = DeviceWithState & { excluded?: boolean };

let inflight: Promise<void> | undefined;

export function loadHome(): Promise<void> {
  inflight ??= (async () => {
    try {
      const [devices, rooms, floors] = await Promise.all([
        api<ListedDevice[]>("/api/v1/devices?include=excluded"),
        api<RoomDto[]>("/api/v1/rooms"),
        api<FloorDto[]>("/api/v1/floors").catch(() => [] as FloorDto[]),
      ]);
      home.devices = devices.filter((device) => !device.excluded);
      home.hidden = devices.filter((device) => device.excluded);
      home.rooms = rooms;
      home.floors = floors;
      home.error = "";
    } catch (error) {
      home.error = error instanceof Error ? error.message : "Could not load devices";
    } finally {
      home.loaded = true;
      inflight = undefined;
    }
  })();
  return inflight;
}

function patchDevice(deviceId: string | undefined, key: string, value: Value): void {
  home.devices = home.devices.map((device) =>
    !deviceId || device.id === deviceId ? patchState(device, key, value) : device,
  );
}

function moveDevice(id: string, excluded: boolean): void {
  const from = excluded ? home.devices : home.hidden;
  const device = from.find((item) => item.id === id);
  if (!device) return;
  if (excluded) {
    home.devices = home.devices.filter((item) => item.id !== id);
    home.hidden = [...home.hidden, device];
  } else {
    home.hidden = home.hidden.filter((item) => item.id !== id);
    home.devices = [...home.devices, device].sort((a, b) => a.name.localeCompare(b.name));
  }
}

let noticeSeq = 0;
let noticeTimer: ReturnType<typeof setTimeout> | undefined;

export function notify(text: string, undo?: () => void): void {
  if (noticeTimer) clearTimeout(noticeTimer);
  home.notice = { text, undo, id: ++noticeSeq };
  noticeTimer = setTimeout(() => (home.notice = null), 6000);
}

export function findDevice(id: string): (DeviceWithState & { hidden?: boolean }) | undefined {
  const visible = home.devices.find((device) => device.id === id);
  if (visible) return visible;
  const hidden = home.hidden.find((device) => device.id === id);
  return hidden ? { ...hidden, hidden: true } : undefined;
}

/**
 * Hide a device from the bridge: it disappears from lists, HomeKit, MCP and the
 * API and cannot be switched until it is shown again.
 */
export async function setDeviceHidden(
  device: Pick<DeviceWithState, "id" | "name">,
  hidden: boolean,
  options: { undoable?: boolean } = {},
): Promise<void> {
  moveDevice(device.id, hidden);
  try {
    await api(`/api/v1/devices/${encodeURIComponent(device.id)}/visibility`, {
      method: "PUT",
      body: JSON.stringify({ excluded: hidden }),
    });
    if (options.undoable !== false) {
      notify(
        hidden ? `“${device.name}” hidden` : `“${device.name}” is back`,
        () => void setDeviceHidden(device, !hidden, { undoable: false }),
      );
    }
  } catch (error) {
    moveDevice(device.id, !hidden);
    notify(error instanceof Error ? error.message : "Could not change visibility");
  }
}

let users = 0;
let stop: (() => void) | undefined;

/** Keep `home` loaded and live while at least one page uses it. */
export function watchHome(): () => void {
  users += 1;
  if (users === 1) {
    void loadHome();
    let lastStatus = "";
    stop = connectEvents((event) => {
      if (event.type === "capability") {
        patchDevice(event.payload.deviceId, event.payload.capability, event.payload.value);
      } else if (event.type === "state") {
        patchDevice(undefined, event.payload.ko, event.payload.value);
      } else if (event.type === "device-visibility") {
        moveDevice(event.payload.id, event.payload.excluded);
      } else if (event.type === "connection") {
        const status = String(event.payload.status);
        if (status === "ready" && lastStatus && lastStatus !== "ready") void loadHome();
        lastStatus = status;
      }
    });
  } else if (!home.loaded) {
    void loadHome();
  }
  return () => {
    users -= 1;
    if (users === 0) {
      stop?.();
      stop = undefined;
    }
  };
}

export const pendingKey = (deviceId: string, capabilityId: string) => `${deviceId}|${capabilityId}`;

/** Write a capability with an optimistic update that is rolled back on failure. */
export async function setCapability(
  device: Pick<DeviceWithState, "id" | "state">,
  capability: DeviceCapability,
  value: number,
): Promise<void> {
  const key = pendingKey(device.id, capability.id);
  const previous = device.state[capability.id];
  home.pending = { ...home.pending, [key]: true };
  home.writeError = "";
  if (capability.kind !== "tilt" && capability.kind !== "momentary") {
    patchDevice(device.id, capability.id, value);
  }
  try {
    await api(
      `/api/v1/devices/${encodeURIComponent(device.id)}/capabilities/${encodeURIComponent(capability.id)}`,
      { method: "PUT", body: JSON.stringify({ value }) },
    );
  } catch (error) {
    if (previous !== undefined) patchDevice(device.id, capability.id, previous);
    home.writeError = error instanceof Error ? error.message : "Write failed";
  } finally {
    const { [key]: _done, ...rest } = home.pending;
    home.pending = rest;
  }
}

export function roomName(roomId: string): string {
  return home.rooms.find((room) => room.id === roomId)?.name ?? roomId;
}

export function deviceRooms(device: Pick<DeviceWithState, "roomIds">): string {
  const known = (device.roomIds ?? []).filter((id) => home.rooms.some((room) => room.id === id));
  return known.map(roomName).join(", ");
}
