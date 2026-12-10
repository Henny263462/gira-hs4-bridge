"""Lights and dimmers."""

from __future__ import annotations

from typing import Any

from homeassistant.components.light import ATTR_BRIGHTNESS, ColorMode, LightEntity
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import GiraConfigEntry
from .entity import GiraEntity, entities_for
from .mapping import as_float, is_on


async def async_setup_entry(
    hass: HomeAssistant, entry: GiraConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    async_add_entities(entities_for(entry.runtime_data, "light", GiraLight))


class GiraLight(GiraEntity, LightEntity):
    @property
    def _dimmable(self) -> bool:
        return "brightness" in self.spec.caps

    @property
    def color_mode(self) -> ColorMode:
        return ColorMode.BRIGHTNESS if self._dimmable else ColorMode.ONOFF

    @property
    def supported_color_modes(self) -> set[ColorMode]:
        return {self.color_mode}

    @property
    def brightness(self) -> int | None:
        percent = as_float(self.value("brightness"))
        return None if percent is None else round(percent * 255 / 100)

    @property
    def is_on(self) -> bool | None:
        power = is_on(self.value("on")) if "on" in self.spec.caps else None
        percent = as_float(self.value("brightness"))
        if power is None and percent is not None:
            # No power value from the HomeServer yet: a level above 0 means on.
            return percent > 0
        return power

    async def async_turn_on(self, **kwargs: Any) -> None:
        if ATTR_BRIGHTNESS in kwargs and self._dimmable:
            await self.write("brightness", round(kwargs[ATTR_BRIGHTNESS] * 100 / 255))
        elif "on" in self.spec.caps:
            await self.write("on", 1)
        else:
            await self.write("brightness", 100)

    async def async_turn_off(self, **kwargs: Any) -> None:
        if "on" in self.spec.caps:
            await self.write("on", 0)
        else:
            await self.write("brightness", 0)
