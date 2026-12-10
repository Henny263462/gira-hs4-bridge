"""Blinds and shutters. The HomeServer moves them by direction (0 = up, 1 = down)."""

from __future__ import annotations

from typing import Any

from homeassistant.components.cover import CoverDeviceClass, CoverEntity, CoverEntityFeature
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddEntitiesCallback

from . import GiraConfigEntry
from .entity import GiraEntity, entities_for


async def async_setup_entry(
    hass: HomeAssistant, entry: GiraConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    async_add_entities(entities_for(entry.runtime_data, "cover", GiraCover))


class GiraCover(GiraEntity, CoverEntity):
    _attr_device_class = CoverDeviceClass.BLIND
    # No position feedback: the state is what we last sent.
    _attr_assumed_state = True

    @property
    def supported_features(self) -> CoverEntityFeature:
        features = CoverEntityFeature.OPEN | CoverEntityFeature.CLOSE
        if "stop" in self.spec.caps:
            features |= CoverEntityFeature.STOP
        return features

    @property
    def is_closed(self) -> bool | None:
        return None

    async def async_open_cover(self, **kwargs: Any) -> None:
        await self.write("position", 0)

    async def async_close_cover(self, **kwargs: Any) -> None:
        await self.write("position", 1)

    async def async_stop_cover(self, **kwargs: Any) -> None:
        await self.write("stop", 1)
