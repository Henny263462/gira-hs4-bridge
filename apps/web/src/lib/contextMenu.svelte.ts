/** Right-click menu for a device, rendered once by the layout. */
export const deviceMenu = $state({ open: false, x: 0, y: 0, deviceId: "" });

export function openDeviceMenu(event: MouseEvent, deviceId: string): void {
  event.preventDefault();
  deviceMenu.deviceId = deviceId;
  deviceMenu.x = event.clientX;
  deviceMenu.y = event.clientY;
  deviceMenu.open = true;
}

export function closeDeviceMenu(): void {
  deviceMenu.open = false;
}
