"""Switching actuators and binary outputs."""

from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import GiraConfigEntry
from .entity import GiraEntity, entities_for
from .mapping import is_on


async def async_setup_entry(
    hass: HomeAssistant, entry: GiraConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    async_add_entities(entities_for(entry.runtime_data, "switch", GiraSwitch))


class GiraSwitch(GiraEntity, SwitchEntity):
    @property
    def is_on(self) -> bool | None:
        # Some outputs report their state on a separate read datapoint.
        return is_on(self.value("state" if "state" in self.spec.caps else "on"))

    async def async_turn_on(self, **kwargs: Any) -> None:
        await self.write("on", 1)

    async def async_turn_off(self, **kwargs: Any) -> None:
        await self.write("on", 0)
