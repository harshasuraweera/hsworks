# hsworks

Small, focused, dependency-free libraries for JavaScript/TypeScript and Python, developed in one monorepo.

| Ecosystem | Package name | Source |
| --- | --- | --- |
| npm | `@hsworks/<name>` | `packages/js/<name>` |
| PyPI | `hsworks-<name>` (import `hsworks.<name>`) | `packages/py/<name>` |

See `registry.json` for the full list and the status of each library. Libraries that aren't built yet have full specifications in `specs/`; start with `specs/README.md`.

## Development

Requirements: Node 18+, [uv](https://docs.astral.sh/uv/).

```sh
npm install                 # JS workspace and dev tools
uv sync --all-packages      # Python workspace and dev tools
npm run new -- <name>       # scaffold a library (JS and Python)
npm test                    # all JS tests
uv run pytest packages/py   # all Python tests
```

Conventions for contributors and agents are in `CLAUDE.md`. Claude Code skills (`new-lib`, `implement-lib`, `quality-gate`, `release`) and subagents (`lib-builder`, `lib-reviewer`, `lib-tester`) live in `.claude/`.

## Releasing

Releases are published only from GitHub Actions (`.github/workflows/release.yml`) on merge to `main`, and only once the repository variable `RELEASE_ENABLED` is set to `true`.

- JS: add a changeset (`npx changeset`). Merging opens a "Version Packages" PR, and merging that PR publishes to npm with provenance.
- Python: bump `version` in the package's `pyproject.toml`. Any version not yet on PyPI is built and published.

Opening a PR does not test PyPI publishing; the release workflow runs on pushes to `main`. Before enabling releases, preview the Python packages that would be published with `uv run --no-project python scripts/py-unpublished.py`: it checks every Python package and returns all versions not yet on PyPI.

One-time setup per package:

- PyPI: add a pending trusted publisher (owner `harshasuraweera`, repo `hsworks`, workflow `release.yml`, environment `pypi`).
- npm: the first publish of a new package uses the `NPM_TOKEN` secret. After that, configure trusted publishing for the package on npmjs.com and the token is no longer needed for it.

## License

MIT
