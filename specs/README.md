# Library specs and handoff guide

This folder holds the specification for every library in `registry.json` that hasn't been built yet. Each `specs/<name>.md` follows `_TEMPLATE.md` and contains everything needed to build the library: its purpose, a draft README, the API for both languages, precise behaviour rules, error types, edge cases and shared test vectors.

## State of the project

- Built and tested: all 50 libraries, in both JavaScript and Python (see `packages/js` and `packages/py`). Their status in `registry.json` is `implemented`.
- Specified, not built: every library with a spec here. Its status in `registry.json` is `idea`.
- Published: none yet (see "Releasing" in the root `README.md`).

## How to build a library from its spec

The steps below work for a human, or for any AI agent that can run shell commands. Read `CLAUDE.md` first; it lists the repo conventions and library rules.

1. Scaffold: `npm run new -- <name>`, then `npm install` and `uv sync --all-packages`.
2. Implement from `specs/<name>.md`:
   - Write the shared test vectors into both test files first.
   - Implement `packages/js/<name>/src/index.ts` and `packages/py/<name>/src/hsworks/<snake_name>/__init__.py`.
   - Copy the draft README into both package READMEs, adjusted to the language. Make each README example a test.
3. Harden: follow the lessons in `.claude/batch-rules.md`, which come from bugs found in earlier batches. They cover linear time on hostile input, explicit character classes, number parity, prototype-pollution safety, and null versus undefined.
4. Adversarial pass: add `test/adversarial.test.ts` and `tests/test_adversarial.py` that try to break the library, and compare JS and Python outputs on the same tricky inputs.
5. Run the quality gate in `.claude/skills/quality-gate/SKILL.md`. Every check must pass, including coverage of at least 90%.
6. Set the library's status to `implemented` in `registry.json`, commit, and push. CI tests Node 18-24 and Python 3.9-3.13. The site at hsworks.harshasuraweera.com redeploys automatically.

`packages/js/slugify` and `packages/py/slugify` are the smallest complete reference. Larger examples are `parse-duration` and `semver-compare`.

With Claude Code, the `.claude/agents` and `.claude/skills` folders automate these steps. The `lib-builder` agent handles steps 1-5, the `lib-tester` agent handles step 4, and the `lib-reviewer` agent reviews the result.

## Specs

Every library still in the `idea` state has a `<name>.md` file in this folder, 34 in all. `OPEN_QUESTIONS.md` lists the design decisions the spec writers flagged; each spec already states a default, so building doesn't have to wait on them. A few items there should be verified before release, such as the IBAN length table.
