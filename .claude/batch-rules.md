# Parallel batch rules

Several agents build different libraries in this same working tree at the same time. The coordinator has already scaffolded your library and installed all dependencies.

- Edit only files under `packages/js/<name>` and `packages/py/<name>`. Never touch `registry.json`, root files, templates, lock files or other packages.
- Never run `npm install`, `uv sync`, `uv lock` or `uv add`. Prefix every Python command with `uv run --no-sync`. Skip step 1 of the quality-gate skill.
- Build the Python dist into `dist-check/<name>` and delete only that folder afterwards.
- Parallel agents share the root `.coverage` file, so give pytest a private one: prefix coverage runs with `COVERAGE_FILE=.coverage.<name>`, and delete that file afterwards.
- Run Biome on your package with `npx biome check --write packages/js/<name>`, then confirm `npx biome check packages/js/<name>` exits 0. Run `uv run --no-sync ruff format packages/py/<name>` before `ruff check`.
- Use `packages/js/slugify` and `packages/py/slugify` as the reference for code style, test style (shared test vectors in both languages, README examples covered by tests), README structure and keywords.
- JS and Python behaviour must be identical for the same inputs, using camelCase names in JS and snake_case in Python. Where the languages genuinely differ, document it in both READMEs.
- Lessons from earlier batches; design for these from the start:
  - Linear time on hostile input. Avoid lazy or backtracking-prone regexes (`[\s\S]*?`, nested quantifiers), and avoid rescanning to the end of the string from every position. Test 100k+ character adversarial inputs, with generous absolute time bounds (at least 10x headroom), never ratios.
  - Define character classes explicitly and identically in both languages. Never rely on JS `\s` versus Python `\s`, or on `re.IGNORECASE` (it folds `ſ` and `K`). Treat combining marks as part of the preceding character.
  - Number parity: JS accepts only safe integers, so Python must reject ints with absolute value above `2**53 - 1` wherever JS would. Guard against overflow to Infinity/NaN in JS, and against `OverflowError` in Python. Never leak an unexpected exception type.
  - In JS, never let `__proto__`, `constructor` or `prototype` keys from input write through to prototypes.
  - Use `undefined` (not `null`) as "not provided" in JS options, and reject `null` where Python would reject `None`.
- Do not commit. Finish with a short report covering the public API, test counts and coverage per language, gate results, and any open questions.
