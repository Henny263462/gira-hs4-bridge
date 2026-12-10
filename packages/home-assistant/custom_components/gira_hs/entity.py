"""Base entity for devices of a Gira Bridge."""

from __future__ import annotations

from typing import Any

from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN, MANUFACTURER
from .coordinator import GiraCoordinator
from .mapping import EntitySpec, value_of


class GiraEntity(CoordinatorEntity[GiraCoordinator]):
    _attr_has_entity_name = True

    def __init__(self, coordinator: GiraCoordinator, device: dict[str, Any], spec: EntitySpec) -> None:
        super().__init__(coordinator)
        self.device_id = device["id"]
        self.spec = spec
        self._attr_unique_id = f"{device['id']}_{spec.key}"
        # The device's main entity carries the device name; extras get a suffix.
        self._attr_name = None
        rooms = coordinator.data.get("rooms", {})
        area = next((rooms[r] for r in device.get("roomIds", []) if r in rooms), None)
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, device["id"])},
            name=device.get("name"),
            manufacturer=MANUFACTURER,
            model=device.get("templateId"),
            suggested_area=area,
        )

    @property
    def available(self) -> bool:
        return super().available and self.device_id in self.coordinator.data.get("devices", {})

    def value(self, cap_key: str) -> Any:
        values = self.coordinator.data.get("states", {}).get(self.device_id, {})
        return value_of(values, self.spec.caps.get(cap_key))

    async def write(self, cap_key: str, value: Any) -> None:
        cap = self.spec.caps[cap_key]
        await self.coordinator.client.set_capability(self.device_id, cap["id"], value)
        self.coordinator.set_local(self.device_id, cap, value)


def entities_for(coordinator: GiraCoordinator, platform: str, factory) -> list[GiraEntity]:
    from .mapping import entity_specs

    out = []
    for device in coordinator.data.get("devices", {}).values():
        for spec in entity_specs(device):
            if spec.platform == platform:
                out.append(factory(coordinator, device, spec))
    return out
