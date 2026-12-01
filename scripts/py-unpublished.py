"""Print workspace package names whose current version is not yet on PyPI."""

from __future__ import annotations

import json
import sys
import tomllib
import urllib.error
import urllib.request
from pathlib import Path


def on_pypi(name: str, version: str) -> bool:
    try:
        with urllib.request.urlopen(f"https://pypi.org/pypi/{name}/{version}/json", timeout=20):
            return True
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return False
        raise


def main() -> int:
    root = Path(__file__).resolve().parent.parent / "packages" / "py"
    pending = []
    for pyproject in sorted(root.glob("*/pyproject.toml")):
        project = tomllib.loads(pyproject.read_text(encoding="utf-8"))["project"]
        if not on_pypi(project["name"], project["version"]):
            pending.append(project["name"])
    print(json.dumps(pending))
    return 0


if __name__ == "__main__":
    sys.exit(main())
