# Parallel batch rules

Several agents build different libraries in this same working tree at the same time. The coordinator has already scaffolded your library and installed all dependencies.

- Edit only files under `packages/js/<name>` and `packages/py/<name>`. Never touch `registry.json`, root files, templates, lock files or other packages.
- Never run `npm install`, `uv sync`, `uv lock` or `uv add`. Prefix every Python command with `uv run --no-sync`. Skip step 1 of the quality-gate skill.
- Build the Python dist into `dist-check/<name>` and delete only that folder afterwards.
- Run Biome on your package with `npx biome check --write packages/js/<name>`, then confirm `npx biome check packages/js/<name>` exits 0. Run `uv run --no-sync ruff format packages/py/<name>` before `ruff check`.
- Use `packages/js/slugify` and `packages/py/slugify` as the reference for code style, test style (shared test vectors in both languages, README examples covered by tests), README structure and keywords.
- JS and Python behaviour must be identical for the same inputs, using camelCase names in JS and snake_case in Python. Where the languages genuinely differ, document it in both READMEs.
- Do not commit. Finish with a short report covering the public API, test counts and coverage per language, gate results, and any open questions.
