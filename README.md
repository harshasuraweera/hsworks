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

Releases are published only from GitHub Actions (`.github/workflows/release.yml`) when the repository variable `RELEASE_ENABLED` is `true`.

- JS: add a changeset (`npx changeset`). Merging opens a "Version Packages" PR, and merging that PR publishes to npm with provenance.
- Python: run the Release workflow on `main` with a comma-separated batch of package names whose trusted publishers are configured. After all packages are set up, set `PYPI_RELEASE_ENABLED` to `true` to publish unpublished versions automatically on pushes to `main`. Bump `version` in the package's `pyproject.toml` for subsequent releases.

Opening a PR does not test PyPI publishing. Preview unpublished Python versions with `uv run --no-project python scripts/py-unpublished.py`. PyPI currently limits the number of pending publishers per organization, so register and publish new packages in batches; publishing converts pending publishers to ordinary publishers and frees pending slots.

One-time setup per package:

- PyPI: add a pending trusted publisher from the `hsworks` organization's Publishing page for each new project (owner `harshasuraweera`, repo `hsworks`, workflow `release.yml`, environment `pypi-<PyPI project name>`). For example, `hsworks-slugify` uses `pypi-hsworks-slugify`. Existing projects need a trusted publisher configured in their project settings. Configure protection rules separately for each GitHub environment if required.
- npm: the first publish of a new package uses the `NPM_TOKEN` secret. After that, configure trusted publishing for the package on npmjs.com and the token is no longer needed for it.

## License

MIT
