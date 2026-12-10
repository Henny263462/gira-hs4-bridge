"""Scenes stored in the HomeServer."""

from __future__ import annotations

from homeassistant.components.button import ButtonEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import GiraConfigEntry
from .entity import GiraEntity, entities_for


async def async_setup_entry(
    hass: HomeAssistant, entry: GiraConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    async_add_entities(entities_for(entry.runtime_data, "button", GiraSceneButton))


class GiraSceneButton(GiraEntity, ButtonEntity):
    _attr_icon = "mdi:palette"

    async def async_press(self) -> None:
        await self.write("recall", 1)
