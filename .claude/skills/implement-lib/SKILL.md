---
name: implement-lib
description: Implement a scaffolded library end to end (API design, code, tests, README) in JS and/or Python following CLAUDE.md rules. Use after new-lib, or when a registry entry has status scaffolded.
---

# implement-lib

Inputs: the library name, plus the description from `registry.json`.

1. Design the API first. Write a short spec as a comment at the top of the test file: exported functions, signatures, options, defaults and error behaviour. Keep the JS and Python APIs equivalent (camelCase in JS, snake_case in Python).
2. Write the tests before the implementation: normal cases, edge cases (empty, Unicode, huge, invalid types) and each error. Use the same test vectors in both languages.
3. Implement in `src/` with no runtime dependencies. Replace the template `placeholder` export completely.
4. Write the README: pitch, install, a usage example that runs, a full API reference with options and errors, and the sibling-language link. Add 3-6 `keywords` to package.json/pyproject.toml.
5. Run the `quality-gate` skill and fix everything until it passes.
6. Set the status in `registry.json` to `implemented`.

Prefer correctness and clarity over features. If a requirement is ambiguous, pick the behaviour of the most popular existing library in that space and document it.
