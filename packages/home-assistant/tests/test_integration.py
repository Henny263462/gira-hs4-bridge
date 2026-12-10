"""Loads the integration in a real Home Assistant against a real Gira Bridge."""

from __future__ import annotations

import asyncio

import pytest
from homeassistant import config_entries
from homeassistant.const import STATE_OFF, STATE_ON
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import device_registry as dr, entity_registry as er

from custom_components.gira_hs.const import DOMAIN

from tests.bridge_fixture import BridgeFixture


@pytest.fixture(scope="module")
def bridge():
    fixture = BridgeFixture()
    yield fixture
    fixture.close()


async def _setup(hass: HomeAssistant, bridge: BridgeFixture) -> config_entries.ConfigEntry:
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": config_entries.SOURCE_USER})
    assert result["type"] is FlowResultType.FORM
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {"url": bridge.url.removeprefix("http://"), "api_key": bridge.api_key}
    )
    assert result["type"] is FlowResultType.CREATE_ENTRY, result
    await hass.async_block_till_done()
    return result["result"]


async def _wait(predicate, timeout: float = 5) -> None:
    for _ in range(int(timeout / 0.05)):
        if predicate():
            return
        await asyncio.sleep(0.05)
    raise AssertionError("condition not met in time")


async def test_config_flow_rejects_bad_key(hass: HomeAssistant, bridge: BridgeFixture) -> None:
    result = await hass.config_entries.flow.async_init(DOMAIN, context={"source": config_entries.SOURCE_USER})
    result = await hass.config_entries.flow.async_configure(
        result["flow_id"], {"url": bridge.url, "api_key": "gira_wrong"}
    )
    assert result["type"] is FlowResultType.FORM
    assert result["errors"] == {"base": "invalid_auth"}


async def test_entities_control_and_live_updates(hass: HomeAssistant, bridge: BridgeFixture) -> None:
    entry = await _setup(hass, bridge)
    assert entry.state is config_entries.ConfigEntryState.LOADED

    entities = er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id)
    domains = {e.domain for e in entities}
    assert {"light", "switch", "cover", "climate", "binary_sensor"} <= domains, domains
    devices = dr.async_entries_for_config_entry(dr.async_get(hass), entry.entry_id)
    assert any(d.name == "Dimmer" and d.manufacturer == "Gira" for d in devices)

    dimmer = next(e for e in entities if e.domain == "light" and e.unique_id.endswith("_light")
                  and hass.states.get(e.entity_id).attributes.get("supported_color_modes") == ["brightness"])
    await hass.services.async_call(
        "light", "turn_on", {"entity_id": dimmer.entity_id, "brightness": 128}, blocking=True
    )
    state = hass.states.get(dimmer.entity_id)
    assert state.state == STATE_ON
    assert abs(state.attributes["brightness"] - 128) <= 2

    # The write went through the bridge to the (simulated) HomeServer.
    coordinator = entry.runtime_data
    device_id = dimmer.unique_id.removesuffix("_light")
    bridge_states = await coordinator.client.states()
    assert any(float(v) == 50 for k, v in bridge_states[device_id].items() if "brightness" in k)

    # Change it elsewhere (another client) and wait for the live event.
    brightness_cap = next(c for c in coordinator.data["devices"][device_id]["capabilities"] if c["kind"] == "brightness")
    await coordinator.client.set_capability(device_id, brightness_cap["id"], 0)
    await _wait(lambda: hass.states.get(dimmer.entity_id).state == STATE_OFF)

    switch = next(e for e in entities if e.domain == "switch")
    await hass.services.async_call("switch", "turn_off", {"entity_id": switch.entity_id}, blocking=True)
    assert hass.states.get(switch.entity_id).state == STATE_OFF

    climate = next(e for e in entities if e.domain == "climate")
    await hass.services.async_call(
        "climate", "set_temperature", {"entity_id": climate.entity_id, "temperature": 21.5}, blocking=True
    )
    assert hass.states.get(climate.entity_id).attributes["temperature"] == 21.5

    assert await hass.config_entries.async_unload(entry.entry_id)
    await hass.async_block_till_done()
