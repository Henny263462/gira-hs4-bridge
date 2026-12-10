"""Window/door contacts and binary inputs."""

from __future__ import annotations

from homeassistant.components.binary_sensor import BinarySensorDeviceClass, BinarySensorEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import GiraConfigEntry
from .entity import GiraEntity, entities_for
from .mapping import is_on


async def async_setup_entry(
    hass: HomeAssistant, entry: GiraConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    async_add_entities(entities_for(entry.runtime_data, "binary_sensor", GiraBinarySensor))


class GiraBinarySensor(GiraEntity, BinarySensorEntity):
    def __init__(self, coordinator, device, spec) -> None:
        super().__init__(coordinator, device, spec)
        if spec.key == "contact":
            self._attr_device_class = (
                BinarySensorDeviceClass.WINDOW
                if device.get("semanticType") == "window"
                else BinarySensorDeviceClass.OPENING
            )

    @property
    def is_on(self) -> bool | None:
        return is_on(self.value("value"))
