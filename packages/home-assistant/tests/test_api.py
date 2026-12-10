"""API client and entity mapping against a real Gira Bridge (no Home Assistant needed)."""

from __future__ import annotations

import asyncio
import sys
import unittest
from pathlib import Path

import aiohttp

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "custom_components" / "gira_hs"))

from api import GiraAuthError, GiraBridgeClient, GiraBridgeError, normalize_url  # noqa: E402
from mapping import entity_specs, is_on, value_of  # noqa: E402

from tests.bridge_fixture import BridgeFixture  # noqa: E402


class MappingTest(unittest.TestCase):
    def test_normalize_url(self) -> None:
        self.assertEqual(normalize_url("192.168.1.20:8787/"), "http://192.168.1.20:8787")
        self.assertEqual(normalize_url("https://bridge"), "https://bridge")

    def test_dimmer_becomes_dimmable_light(self) -> None:
        device = {
            "id": "d",
            "semanticType": "dimmer",
            "capabilities": [
                {"id": "on:s", "kind": "on", "writable": True},
                {"id": "b:v", "kind": "brightness", "writable": True},
            ],
        }
        [spec] = entity_specs(device)
        self.assertEqual(spec.platform, "light")
        self.assertEqual(set(spec.caps), {"on", "brightness"})

    def test_blind_thermostat_contact_scene(self) -> None:
        blind = {"semanticType": "blind", "capabilities": [
            {"id": "p", "kind": "position", "writable": True},
            {"id": "t", "kind": "tilt", "writable": True},
        ]}
        self.assertEqual([(s.platform, set(s.caps)) for s in entity_specs(blind)], [("cover", {"position", "stop"})])
        heat = {"semanticType": "setpoint", "capabilities": [
            {"id": "s", "kind": "target_temperature", "writable": True},
            {"id": "c", "kind": "current_temperature", "writable": False},
        ]}
        self.assertEqual([s.platform for s in entity_specs(heat)], ["climate"])
        window = {"semanticType": "window", "capabilities": [{"id": "w", "kind": "contact", "writable": False}]}
        self.assertEqual([s.platform for s in entity_specs(window)], ["binary_sensor"])
        scene = {"semanticType": "scene", "capabilities": [
            {"id": "r", "kind": "scene_recall", "writable": True},
            {"id": "l", "kind": "scene_learn", "writable": True},
        ]}
        self.assertEqual([s.platform for s in entity_specs(scene)], ["button"])

    def test_values(self) -> None:
        self.assertEqual(value_of({"on:s": 1}, {"id": "on:s", "kind": "on"}), 1)
        self.assertEqual(value_of({"on": "0"}, {"id": "x", "kind": "on"}), "0")
        self.assertTrue(is_on("1"))
        self.assertFalse(is_on(0))
        self.assertIsNone(is_on(None))


class ClientTest(unittest.IsolatedAsyncioTestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.bridge = BridgeFixture()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.bridge.close()

    async def asyncSetUp(self) -> None:
        self.session = aiohttp.ClientSession()
        self.client = GiraBridgeClient(self.session, self.bridge.url, self.bridge.api_key)

    async def asyncTearDown(self) -> None:
        await self.session.close()

    async def test_devices_states_and_entities(self) -> None:
        devices = await self.client.devices()
        states = await self.client.states()
        rooms = await self.client.rooms()
        self.assertTrue(rooms)
        by_name = {d["name"]: d for d in devices}
        self.assertIn("Dimmer", by_name)
        self.assertEqual(set(states), {d["id"] for d in devices})
        platforms = {s.platform for d in devices for s in entity_specs(d)}
        self.assertTrue({"light", "switch", "cover", "climate", "binary_sensor"} <= platforms, platforms)

    async def test_write_and_live_event(self) -> None:
        events: list[dict] = []
        connected = asyncio.Event()

        def on_connection(up: bool) -> None:
            if up:
                connected.set()

        listener = asyncio.create_task(self.client.listen(events.append, on_connection, retry_seconds=0.2))
        try:
            await asyncio.wait_for(connected.wait(), 5)
            dimmer = next(d for d in await self.client.devices() if d["name"] == "Dimmer")
            brightness = next(c for c in dimmer["capabilities"] if c["kind"] == "brightness")
            await self.client.set_capability(dimmer["id"], brightness["id"], 70)
            for _ in range(100):
                if any(
                    e.get("type") == "capability"
                    and e["payload"]["deviceId"] == dimmer["id"]
                    and e["payload"]["kind"] == "brightness"
                    and float(e["payload"]["value"]) == 70
                    for e in events
                ):
                    break
                await asyncio.sleep(0.05)
            else:
                self.fail(f"no live event for the write, got {[e.get('type') for e in events]}")
            states = await self.client.states()
            self.assertEqual(float(value_of(states[dimmer["id"]], brightness)), 70)
        finally:
            listener.cancel()

    async def test_errors(self) -> None:
        bad = GiraBridgeClient(self.session, self.bridge.url, "gira_wrong")
        with self.assertRaises(GiraAuthError):
            await bad.devices()
        offline = GiraBridgeClient(self.session, "http://127.0.0.1:1", "x")
        with self.assertRaises(GiraBridgeError):
            await offline.devices()


if __name__ == "__main__":
    unittest.main()
