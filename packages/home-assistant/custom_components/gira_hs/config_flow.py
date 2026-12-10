"""Config flow: address of a Gira Bridge and an API key."""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .api import GiraAuthError, GiraBridgeClient, GiraBridgeError, normalize_url
from .const import CONF_API_KEY, CONF_URL, DOMAIN

SCHEMA = vol.Schema({vol.Required(CONF_URL): str, vol.Required(CONF_API_KEY): str})


class GiraConfigFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input: dict[str, Any] | None = None) -> ConfigFlowResult:
        errors: dict[str, str] = {}
        if user_input is not None:
            url = normalize_url(user_input[CONF_URL])
            client = GiraBridgeClient(
                async_get_clientsession(self.hass), url, user_input[CONF_API_KEY].strip()
            )
            try:
                devices = await client.devices()
                await client.states()
            except GiraAuthError:
                errors["base"] = "invalid_auth"
            except GiraBridgeError:
                errors["base"] = "cannot_connect"
            else:
                await self.async_set_unique_id(url)
                self._abort_if_unique_id_configured()
                return self.async_create_entry(
                    title=f"Gira HomeServer ({url.split('//', 1)[-1]})",
                    data={CONF_URL: url, CONF_API_KEY: user_input[CONF_API_KEY].strip()},
                    description_placeholders={"count": str(len(devices))},
                )
        return self.async_show_form(
            step_id="user",
            data_schema=self.add_suggested_values_to_schema(SCHEMA, user_input or {}),
            errors=errors,
        )
