"""Print workspace package names whose current version is not yet on PyPI."""

from __future__ import annotations

import argparse
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

import tomllib


def on_pypi(name: str, version: str) -> bool:
    try:
        with urllib.request.urlopen(f"https://pypi.org/pypi/{name}/{version}/json", timeout=20):
            return True
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return False
        raise


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--packages", help="Comma-separated package names to check")
    args = parser.parse_args()

    root = Path(__file__).resolve().parent.parent / "packages" / "py"
    projects = {}
    for pyproject in sorted(root.glob("*/pyproject.toml")):
        project = tomllib.loads(pyproject.read_text(encoding="utf-8"))["project"]
        projects[project["name"]] = project["version"]

    names = list(projects)
    if args.packages is not None:
        names = [name.strip() for name in args.packages.split(",")]
        if any(not name for name in names):
            parser.error("--packages must contain non-empty package names")
        if len(set(names)) != len(names):
            parser.error("--packages must not contain duplicate names")
        unknown = set(names) - projects.keys()
        if unknown:
            parser.error(f"unknown packages: {', '.join(sorted(unknown))}")

    pending = [name for name in names if not on_pypi(name, projects[name])]
    if args.packages is not None and len(pending) != len(names):
        parser.error(f"versions already on PyPI: {', '.join(sorted(set(names) - set(pending)))}")
    print(json.dumps(pending))
    return 0


if __name__ == "__main__":
    sys.exit(main())
