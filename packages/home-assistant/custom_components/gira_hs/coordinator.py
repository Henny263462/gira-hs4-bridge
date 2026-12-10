"""Keeps devices and states of one Gira Bridge in sync (REST + live events)."""

from __future__ import annotations

import asyncio
import logging
from datetime import timedelta
from typing import Any

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed

from .api import GiraAuthError, GiraBridgeClient, GiraBridgeError
from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)


class GiraCoordinator(DataUpdateCoordinator[dict[str, Any]]):
    """data = {"devices": {id: device}, "states": {id: values}, "rooms": {id: name}}"""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry, client: GiraBridgeClient) -> None:
        super().__init__(
            hass,
            _LOGGER,
            name=DOMAIN,
            # Live events do the real work; polling only heals missed events.
            update_interval=timedelta(minutes=5),
        )
        self.entry = entry
        self.client = client
        self.live = False
        self._listener: asyncio.Task | None = None
        self._device_ids: set[str] | None = None

    async def _async_update_data(self) -> dict[str, Any]:
        try:
            devices, states, rooms = await asyncio.gather(
                self.client.devices(), self.client.states(), self.client.rooms()
            )
        except GiraAuthError as err:
            raise ConfigEntryAuthFailed(str(err)) from err
        except GiraBridgeError as err:
            raise UpdateFailed(str(err)) from err
        ids = {device["id"] for device in devices}
        if self._device_ids is not None and ids != self._device_ids:
            # Devices were added, removed or hidden in the bridge: rebuild entities.
            _LOGGER.info("Device list changed on %s, reloading", self.client.url)
            self.hass.config_entries.async_schedule_reload(self.entry.entry_id)
        self._device_ids = ids
        return {
            "devices": {device["id"]: device for device in devices},
            "states": states,
            "rooms": {room["id"]: room["name"] for room in rooms},
        }

    def start_live(self) -> None:
        self._listener = self.entry.async_create_background_task(
            self.hass,
            self.client.listen(self._on_event, self._on_connection),
            f"{DOMAIN} live events",
        )

    async def stop_live(self) -> None:
        if self._listener:
            self._listener.cancel()
            self._listener = None

    def _on_connection(self, connected: bool) -> None:
        if connected and not self.live:
            # Catch up on everything that changed while the socket was down.
            self.hass.async_create_task(self.async_request_refresh())
        self.live = connected

    async def _on_event(self, event: dict[str, Any]) -> None:
        kind = event.get("type")
        payload = event.get("payload") or {}
        if kind == "capability" and self.data:
            values = self.data["states"].setdefault(payload.get("deviceId"), {})
            values[payload.get("capability")] = payload.get("value")
            values[payload.get("kind")] = payload.get("value")
            self.async_set_updated_data(self.data)
        elif kind in ("device-visibility", "project") or (
            kind == "discovery" and payload.get("phase") == "ready"
        ):
            await self.async_request_refresh()

    def set_local(self, device_id: str, capability: dict[str, Any], value: Any) -> None:
        """Optimistic update after a write; the live event confirms it."""
        values = self.data["states"].setdefault(device_id, {})
        values[capability["id"]] = value
        values[capability["kind"]] = value
        self.async_set_updated_data(self.data)
