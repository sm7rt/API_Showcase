# API Showcase

A web app where a user picks a platform (Finix first), enters API keys, browses the actions those keys allow, runs one, and sees the result.

## Spec-driven development

- `specs/` is the source of truth. Read [specs/README.md](specs/README.md) first.
- Change the spec (requirements → design → tasks) before changing behaviour. Implement only specs whose status is `Approved`.
- Work through `tasks.md` in order. Tick a task's box in the same commit that finishes it.
- Tests name the requirement IDs they cover, e.g. `it('CORE-3.4 redacts the password …')`.

## Git rules

- **Never commit or push to `main` directly, and never merge PRs.** The owner reviews and merges.
- **One branch per milestone**, cut from the latest `main`:
  - `docs/<topic>` for spec-only changes, e.g. `docs/specs`
  - `feat/core-m<N>-<slug>`, e.g. `feat/core-m0-setup`
  - `feat/finix-<phase>-<slug>`, e.g. `feat/finix-f1-foundation`
  - `fix/<slug>` for bug fixes
- When a milestone needs a branch that hasn't been merged yet, cut the new branch from it and open the PR against it (a stacked PR). Say so in the PR description.
- **Conventional Commits**, with requirement or task IDs where they apply:
  - `feat(core): add buildRequest (CORE-5.4, task 1.2)`
  - `test(finix): cover 403 access-denied mapping (FINIX-5.3)`
  - Types: `feat`, `fix`, `test`, `docs`, `refactor`, `chore`, `build`, `ci`.
  - Scopes: `core`, `finix`, `ui`, `server`, `specs`, `deps`.
- Make small commits, about one per task. Each commit must build and pass `npm test`.
- At the end of a milestone: push the branch and open a PR with `gh pr create`. The description lists the tasks done, the requirement IDs covered, and how it was tested.
- Never commit secrets: `.env*` (except `.env.example`), API keys, or Finix credentials. Sandbox credentials for smoke tests come only from environment variables.
