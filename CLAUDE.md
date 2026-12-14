# API Showcase

A web app where a user picks a platform (Finix first), enters API keys, browses the actions those keys allow, runs one, and sees the result.

## Commands

Node ≥ 22.22.2. Copy `.env.example` to `.env.local` and set `SESSION_SECRET`; the server exits at startup without it.

| Command | What it does |
|---|---|
| `npm run dev` | Dev server |
| `npm test` | Unit tests (node) and UI tests (jsdom) with Vitest |
| `npm run test:e2e` | Playwright end-to-end tests (starts the dev server on port 3100) |
| `npm run test:smoke` | Opt-in tests against real provider sandboxes |
| `npm run typecheck` | `next typegen` + `tsc --noEmit` |
| `npm run lint` | ESLint (`console.*` is banned in `src/server`; use `src/server/logger.ts`) |

This is Next.js 16.5. Its APIs differ from older versions: read the guides in `node_modules/next/dist/docs/` before using a Next.js API (see `AGENTS.md`). Middleware is now `proxy.ts`.

## Spec-driven development

- `specs/` is the source of truth. Read [specs/README.md](specs/README.md) first.
- Change the spec (requirements → design → tasks) before changing behaviour. Implement only specs whose status is `Approved`.
- Work through `tasks.md` in order. Tick a task's box in the same commit that finishes it.
- Tests name the requirement IDs they cover, e.g. `it('CORE-3.4 redacts the password …')`.

## Git rules

- **Never commit or push to `main` directly, and never merge a PR into `main`.** The owner reviews and merges everything that reaches `main`.
- **One branch per milestone**:
  - `docs/<topic>` for spec-only changes, e.g. `docs/specs`
  - `feat/core-m<N>-<slug>`, e.g. `feat/core-m0-setup`
  - `feat/finix-<phase>-<slug>`, e.g. `feat/finix-f1-foundation`
  - `fix/<slug>` for bug fixes
- **Every PR targets `main`.**
  - Cut the branch from the latest `main`. If it needs work that isn't merged yet, cut it from that branch instead, but still target `main`. The PR then shows the earlier branch's commits too, until that PR merges. Say so in the description, and say which PR to merge first.
  - Before starting work, run `git fetch --prune` and check that `origin/main` has every merged PR.
- **Exception, only when really needed:** a PR may target another feature branch, for example to split a large review into parts. Claude may then merge it into that branch itself (`gh pr merge <n> --merge`), because it only reaches `main` through the parent PR the owner reviews. Never use this for `main`.
- **Conventional Commits**, with requirement or task IDs where they apply:
  - `feat(core): add buildRequest (CORE-5.4, task 1.2)`
  - `test(finix): cover 403 access-denied mapping (FINIX-5.3)`
  - Types: `feat`, `fix`, `test`, `docs`, `refactor`, `chore`, `build`, `ci`.
  - Scopes: `core`, `finix`, `ui`, `server`, `specs`, `deps`.
- Make small commits, about one per task. Each commit must build and pass `npm test`.
- At the end of a milestone: push the branch and open a PR with `gh pr create`. The description lists the tasks done, the requirement IDs covered, and how it was tested.
- Never commit secrets: `.env*` (except `.env.example`), API keys, or Finix credentials. Sandbox credentials for smoke tests come only from environment variables.
