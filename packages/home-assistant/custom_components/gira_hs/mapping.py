"""Which Home Assistant entities a bridge device becomes.

Pure functions on the bridge's device JSON; no Home Assistant imports.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

LIGHT_TYPES = {"light", "dimmer"}


@dataclass(frozen=True)
class EntitySpec:
    """One entity for a device: platform, a key unique within the device, capabilities."""

    platform: str
    key: str
    caps: dict[str, dict[str, Any]]


def find(device: dict[str, Any], kind: str, writable: bool | None = None) -> dict[str, Any] | None:
    for cap in device.get("capabilities", []):
        if cap.get("kind") != kind:
            continue
        if writable is not None and bool(cap.get("writable")) != writable:
            continue
        return cap
    return None


def entity_specs(device: dict[str, Any]) -> list[EntitySpec]:
    """Map one device to its entities (most devices become exactly one)."""
    semantic = device.get("semanticType")
    on = find(device, "on", True)
    brightness = find(device, "brightness", True)
    position = find(device, "position", True)
    stop = find(device, "tilt", True)
    target = find(device, "target_temperature", True)
    current = find(device, "current_temperature")
    contact = find(device, "contact")
    binary_write = find(device, "binary", True)
    binary_read = find(device, "binary", False)
    numeric = find(device, "numeric")
    scene = find(device, "scene_recall", True)

    specs: list[EntitySpec] = []
    if (on or brightness) and (semantic in LIGHT_TYPES or brightness):
        caps = {k: v for k, v in {"on": on, "brightness": brightness}.items() if v}
        specs.append(EntitySpec("light", "light", caps))
    elif on:
        specs.append(EntitySpec("switch", "switch", {"on": on}))
    if position:
        caps = {"position": position}
        if stop:
            caps["stop"] = stop
        specs.append(EntitySpec("cover", "cover", caps))
    if target:
        caps = {"target": target}
        if current:
            caps["current"] = current
        specs.append(EntitySpec("climate", "climate", caps))
    elif current:
        specs.append(EntitySpec("sensor", "temperature", {"value": current}))
    if contact:
        specs.append(EntitySpec("binary_sensor", "contact", {"value": contact}))
    if binary_write:
        caps = {"on": binary_write}
        if binary_read:
            caps["state"] = binary_read
        specs.append(EntitySpec("switch", "binary", caps))
    elif binary_read:
        specs.append(EntitySpec("binary_sensor", "binary", {"value": binary_read}))
    if numeric and not specs:
        specs.append(EntitySpec("sensor", "value", {"value": numeric}))
    if scene:
        specs.append(EntitySpec("button", "scene", {"recall": scene}))
    return specs


def value_of(values: dict[str, Any], cap: dict[str, Any] | None) -> Any:
    """Current value of a capability from a device state map."""
    if not cap:
        return None
    for key in (cap.get("id"), cap.get("kind"), cap.get("ko")):
        if key is not None and key in values:
            return values[key]
    return None


def is_on(value: Any) -> bool | None:
    if value is None:
        return None
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return value != 0
    return str(value).strip().lower() in {"1", "true", "on", "yes"}


def as_float(value: Any) -> float | None:
    try:
        return float(value)
    except (TypeError, ValueError):
        return None
