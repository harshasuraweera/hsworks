# libs

Monorepo of small, dependency-free libraries published to npm (`@hsuraweera/<name>`) and PyPI (`hsuraweera-<name>`). Most ideas ship in both languages with the same behaviour.

## Layout

- `packages/js/<name>/` TypeScript library (tsup build, Vitest tests).
- `packages/py/<name>/` Python library, import path `hsuraweera.<snake_name>` (PEP 420 namespace, hatchling, pytest).
- `templates/` source for new packages. `scripts/new-lib.mjs` copies and fills them.
- `registry.json` the backlog. Status flow: `idea` -> `scaffolded` -> `implemented` -> `reviewed` -> `released`.
- `.claude/skills/` workflows (`new-lib`, `implement-lib`, `quality-gate`, `release`); `.claude/agents/` subagents (`lib-builder`, `lib-reviewer`, `lib-tester`).

## Commands

- Scaffold: `npm run new -- <name> [--lang js|py|both]`
- JS, one package: `npm run build -w packages/js/<name>`, `npm run typecheck -w ...`, `npm test -w ...`; lint all with `npm run lint`.
- Python, one package: `uv sync --all-packages`, then `uv run ruff check packages/py/<name>`, `uv run ruff format --check packages/py/<name>`, `uv run mypy packages/py/<name>/src`, `uv run pytest packages/py/<name> --cov=hsuraweera.<snake_name> --cov-fail-under=90`.

## Library rules

- No runtime dependencies. Dev dependencies live only at the repo root.
- Small, focused public API (usually 1-5 exports). Pure functions where possible.
- JS: named exports only, strict TypeScript, no `any` in the public API, JSDoc on every export, works in Node 18+ and browsers unless the library is inherently Node-only.
- Python: 3.9+, full type hints, `py.typed`, docstrings on public functions, `__all__` defined. Use idiomatic `snake_case`; behaviour matches the JS version.
- Throw/raise on invalid input with clear messages (`TypeError`/`RangeError` in JS, `TypeError`/`ValueError` in Python). Document every error.
- Tests: at least 90% line coverage, including edge cases (empty input, Unicode, very large input, invalid types). Every README example must be covered by a test.
- README: one-line pitch, install, a runnable usage example, a full API section and a link to the sibling-language package. Remove every `TODO` before marking `implemented`.
- Versioning: JS through Changesets (`npx changeset`); Python by bumping `version` in `pyproject.toml`. Start at 0.1.0.
- Never publish from a local machine. Publishing happens only in GitHub Actions after merge to `main`.
