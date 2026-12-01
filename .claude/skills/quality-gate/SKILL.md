---
name: quality-gate
description: Run every build, lint, type, test, coverage and packaging check for one library and report pass/fail. Use before marking a library implemented or reviewed, and before any release.
---

# quality-gate

Run all of these for `<name>` and report each result. Every check must pass.

## JS (`packages/js/<name>`)

1. `npm run build -w packages/js/<name>`
2. `npm run typecheck -w packages/js/<name>`
3. `npx biome check packages/js/<name>`
4. `npm test -w packages/js/<name>` (coverage thresholds are enforced in vitest.config.ts)
5. `npm pack --dry-run -w packages/js/<name>`: the tarball contains only `dist/`, `README.md`, `LICENSE`, `package.json`.
6. Smoke test both module formats: `node -e "require('./packages/js/<name>/dist/index.cjs')"` and `node --input-type=module -e "import('./packages/js/<name>/dist/index.js')"`.

## Python (`packages/py/<name>`)

1. `uv sync --all-packages`
2. `uv run ruff check packages/py/<name>` and `uv run ruff format --check packages/py/<name>`
3. `uv run mypy packages/py/<name>/src`
4. `uv run pytest packages/py/<name> --cov=hsuraweera.<snake_name> --cov-fail-under=90`
5. `uv build --package hsuraweera-<name> --out-dir dist-check/<name>` then `uv run twine check dist-check/<name>/*`; delete `dist-check/` afterwards.

## Both

- `grep -rn "TODO\|__[A-Z]*__\|placeholder" packages/*/<name> --include=*.md --include=*.ts --include=*.py` prints nothing.
- No runtime dependencies: `dependencies` is empty or missing in both manifests.
