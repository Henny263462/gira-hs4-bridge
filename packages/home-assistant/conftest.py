"""pytest setup for the custom integration (pytest-homeassistant-custom-component)."""

import pytest

pytest_plugins = "pytest_homeassistant_custom_component"


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(enable_custom_integrations):
    yield


@pytest.fixture(autouse=True)
def allow_bridge_sockets(socket_enabled):
    """The tests talk to a real Gira Bridge on localhost (tests/fixture-server.ts)."""
    yield
