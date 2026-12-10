"""Client for the Gira Bridge REST API and live event socket.

Kept free of Home Assistant imports so it can be tested on its own.
"""

from __future__ import annotations

import asyncio
import json
import logging
from collections.abc import Awaitable, Callable
from typing import Any
from urllib.parse import quote

import aiohttp

_LOGGER = logging.getLogger(__name__)

API_PREFIX = "/api/v1"


class GiraBridgeError(Exception):
    """The bridge could not be reached or answered with an error."""


class GiraAuthError(GiraBridgeError):
    """The API key was rejected or lacks the needed access."""


def normalize_url(value: str) -> str:
    """Accept '192.168.1.20:8787' or a full URL; return 'http://host:port'."""
    url = value.strip().rstrip("/")
    if not url.startswith(("http://", "https://")):
        url = f"http://{url}"
    return url


class GiraBridgeClient:
    """Talks to a Gira Bridge (standalone, add-on, Homebridge or ioBroker)."""

    def __init__(self, session: aiohttp.ClientSession, url: str, api_key: str) -> None:
        self._session = session
        self.url = normalize_url(url)
        self._api_key = api_key

    @property
    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self._api_key}"}

    async def _request(self, method: str, path: str, body: Any = None) -> Any:
        try:
            async with self._session.request(
                method,
                f"{self.url}{API_PREFIX}{path}",
                headers=self._headers,
                json=body,
                timeout=aiohttp.ClientTimeout(total=20),
            ) as response:
                text = await response.text()
                if response.status in (401, 403):
                    raise GiraAuthError(_message(text) or f"HTTP {response.status}")
                if response.status >= 400:
                    raise GiraBridgeError(_message(text) or f"HTTP {response.status}")
                return json.loads(text) if text else None
        except (aiohttp.ClientError, asyncio.TimeoutError) as err:
            raise GiraBridgeError(f"Cannot reach {self.url}: {err}") from err

    async def status(self) -> dict[str, Any]:
        return await self._request("GET", "/status")

    async def devices(self) -> list[dict[str, Any]]:
        return await self._request("GET", "/devices")

    async def rooms(self) -> list[dict[str, Any]]:
        return await self._request("GET", "/rooms")

    async def states(self) -> dict[str, dict[str, Any]]:
        """Values of every device, keyed by device id."""
        items = await self._request("GET", "/states")
        return {item["deviceId"]: item.get("values", {}) for item in items or []}

    async def set_capability(self, device_id: str, capability_id: str, value: Any) -> None:
        await self._request(
            "PUT",
            f"/devices/{quote(device_id, safe='')}/capabilities/{quote(capability_id, safe='')}",
            {"value": value},
        )

    async def listen(
        self,
        on_event: Callable[[dict[str, Any]], Awaitable[None] | None],
        on_connection: Callable[[bool], None] | None = None,
        retry_seconds: float = 5,
    ) -> None:
        """Receive live events until cancelled; reconnects after errors."""
        ws_url = f"{self.url.replace('http', 'ws', 1)}{API_PREFIX}/ws"
        while True:
            try:
                async with self._session.ws_connect(
                    ws_url, headers=self._headers, heartbeat=30
                ) as socket:
                    if on_connection:
                        on_connection(True)
                    async for message in socket:
                        if message.type != aiohttp.WSMsgType.TEXT:
                            continue
                        try:
                            event = json.loads(message.data)
                        except ValueError:
                            continue
                        result = on_event(event)
                        if asyncio.iscoroutine(result):
                            await result
            except asyncio.CancelledError:
                raise
            except Exception as err:  # noqa: BLE001 - keep the listener alive
                _LOGGER.debug("Live events from %s interrupted: %s", self.url, err)
            if on_connection:
                on_connection(False)
            await asyncio.sleep(retry_seconds)


def _message(text: str) -> str | None:
    try:
        return json.loads(text)["error"]["message"]
    except (ValueError, KeyError, TypeError):
        return None
