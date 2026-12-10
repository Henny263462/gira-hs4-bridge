"""Runs tests/fixture-server.mjs: a simulated HomeServer behind a real Gira Bridge."""

from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path

PACKAGE = Path(__file__).resolve().parents[1]


def _server_script() -> str:
    """Bundled build (works anywhere) or the TypeScript source via Node's type stripping."""
    bundled = PACKAGE / "dist" / "fixture-server.mjs"
    return os.environ.get("GIRA_FIXTURE_SERVER") or str(bundled)


class BridgeFixture:
    def __init__(self, *args: str) -> None:
        self._process = subprocess.Popen(
            ["node", _server_script(), *args],
            cwd=PACKAGE,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            text=True,
            env={**os.environ, "NODE_NO_WARNINGS": "1"},
        )
        line = self._process.stdout.readline()
        if not line:
            raise RuntimeError("fixture server did not start")
        data = json.loads(line)
        self.url: str = data["url"]
        self.api_key: str = data["apiKey"]

    def close(self) -> None:
        if self._process.stdin:
            self._process.stdin.close()
        try:
            self._process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            self._process.kill()
