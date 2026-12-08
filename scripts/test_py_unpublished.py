import importlib.util
import json
import sys
from pathlib import Path

import pytest

spec = importlib.util.spec_from_file_location(
    "py_unpublished", Path(__file__).with_name("py-unpublished.py")
)
assert spec is not None and spec.loader is not None
script = importlib.util.module_from_spec(spec)
spec.loader.exec_module(script)


def test_selected_packages_are_checked_in_requested_order(monkeypatch, capsys):
    checked = []
    monkeypatch.setattr(
        script, "on_pypi", lambda name, version: checked.append((name, version)) or False
    )
    monkeypatch.setattr(
        sys, "argv", ["py-unpublished.py", "--packages", "hsworks-business-days, hsworks-args-lite"]
    )

    assert script.main() == 0
    assert json.loads(capsys.readouterr().out) == ["hsworks-business-days", "hsworks-args-lite"]
    assert [name for name, _ in checked] == ["hsworks-business-days", "hsworks-args-lite"]


@pytest.mark.parametrize(
    "packages",
    ["", "hsworks-args-lite,", "hsworks-args-lite,hsworks-args-lite", "not-a-package"],
)
def test_invalid_selection_fails_before_network_check(monkeypatch, packages):
    def unexpected_check(*args):
        pytest.fail("invalid selection must not query PyPI")

    monkeypatch.setattr(script, "on_pypi", unexpected_check)
    monkeypatch.setattr(sys, "argv", ["py-unpublished.py", "--packages", packages])
    with pytest.raises(SystemExit) as exc:
        script.main()
    assert exc.value.code == 2


def test_selected_published_version_fails(monkeypatch, capsys):
    monkeypatch.setattr(script, "on_pypi", lambda name, version: True)
    monkeypatch.setattr(sys, "argv", ["py-unpublished.py", "--packages", "hsworks-args-lite"])
    with pytest.raises(SystemExit) as exc:
        script.main()
    assert exc.value.code == 2
    assert "versions already on PyPI: hsworks-args-lite" in capsys.readouterr().err
