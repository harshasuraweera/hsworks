---
name: new-lib
description: Scaffold a new library package (JS, Python or both) from the repo templates and register it in registry.json. Use when starting a library from the backlog or adding a new idea.
---

# new-lib

1. Look up the name in `registry.json`. If it is not there, choose a kebab-case name that does not already exist under `packages/`, and write a one-line description.
2. Run `npm run new -- <name> --lang <js|py|both>` (add `--desc "..."` for new ideas). The script copies `templates/`, fills placeholders, copies the LICENSE and sets the status to `scaffolded`.
3. Check that no `__PLACEHOLDER__` tokens remain: `grep -rn "__[A-Z]*__" packages/*/<name>` should print nothing.
4. For JS, run `npm install` once at the root so the workspace links the new package.
5. Report the created paths. Do not implement the library here; that is `implement-lib`.
