---
name: release
description: Prepare a library release (changeset for JS, version bump for Python) on a branch and open a PR. Never publishes directly. Use when a library is reviewed and ready to ship.
---

# release

1. Confirm the `quality-gate` skill passes and the `registry.json` status is `reviewed`.
2. Create a branch `release/<name>-<version>`.
3. JS: write `.changeset/<name>-<short-slug>.md` with frontmatter `"@hsuraweera/<name>": minor` (or `patch`/`major`) and a one-line summary. Do not edit the version by hand.
4. Python: bump `version` in `packages/py/<name>/pyproject.toml` (first release stays 0.1.0).
5. Set the status in `registry.json` to `released`.
6. Commit and open a PR with `gh pr create`, summarising the API and linking both package folders.

After merge, `.github/workflows/release.yml` publishes Python versions that aren't on PyPI yet. For JS it opens or updates the Changesets "Version Packages" PR, and merging that PR publishes to npm.
