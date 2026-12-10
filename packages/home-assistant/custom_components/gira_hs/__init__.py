"""Gira HomeServer integration: entities from a Gira Bridge."""

from __future__ import annotations

from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .api import GiraBridgeClient
from .const import CONF_API_KEY, CONF_URL, PLATFORMS
from .coordinator import GiraCoordinator

type GiraConfigEntry = ConfigEntry[GiraCoordinator]


async def async_setup_entry(hass: HomeAssistant, entry: GiraConfigEntry) -> bool:
    client = GiraBridgeClient(
        async_get_clientsession(hass), entry.data[CONF_URL], entry.data[CONF_API_KEY]
    )
    coordinator = GiraCoordinator(hass, entry, client)
    await coordinator.async_config_entry_first_refresh()
    entry.runtime_data = coordinator
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)
    coordinator.start_live()
    return True


async def async_unload_entry(hass: HomeAssistant, entry: GiraConfigEntry) -> bool:
    await entry.runtime_data.stop_live()
    return await hass.config_entries.async_unload_platforms(entry, PLATFORMS)
