# Core: Tasks

Status: Approved
Implements: [requirements.md](requirements.md) · [design.md](design.md)

Each task is done when its tests pass. Tests name the requirement IDs they cover, e.g. `it('CORE-3.4 redacts the password from error bodies')`.

## M0 Project setup
- [x] 0.1 Scaffold Next.js (App Router, TypeScript strict, ESLint), Tailwind, shadcn/ui. Add Vitest, MSW and Playwright. Scripts: `dev`, `build`, `test`, `test:e2e`, `test:smoke`. (NFR-1, NFR-6)
- [ ] 0.2 `.env.example` with `SESSION_SECRET`. Fail at startup if it is missing or shorter than 32 characters. Update `.gitignore`. (NFR-6)
- [ ] 0.3 A logger that writes structured lines, and a lint rule banning `console.*` in `src/server/**`. (NFR-5)

## M1 Core model
- [ ] 1.1 `src/core/provider.ts`: the types from design §3. (CORE-7.1, 7.2)
- [ ] 1.2 `buildRequest(action, params)`: fill the path template (URL-encode values), serialize the query (skip empty values, repeat array keys), attach the body. Tests: placeholders, encoding, missing params. (CORE-5.4)
- [ ] 1.3 `redact(value, secrets)` over strings and nested JSON, including the Base64 `user:pass` form. (CORE-3.4)
- [ ] 1.4 `NormalizedError` helpers, plus network and timeout errors. (CORE-5.8, CORE-6.5)
- [ ] 1.5 Registry and the registry check test, run against a fake provider. (CORE-7.3, 7.4)

## M2 Server
- [ ] 2.1 Session module on `iron-session`: seal, unseal, 30-minute idle expiry, refresh on use. (CORE-3.2, 3.3)
- [ ] 2.2 Origin check for `POST` and `DELETE`. (CORE-3.6)
- [ ] 2.3 `GET /api/providers`. (CORE-1.1, 1.3)
- [ ] 2.4 `POST`, `GET` and `DELETE /api/session`, with verify and a 15 s timeout. Test that credentials never appear in any response body or log line. (CORE-2.3–2.7, CORE-3.1)
- [ ] 2.5 `GET /api/providers/:id/actions`: Zod → JSON Schema, plus availability. (CORE-4.1, 4.2, 4.4)
- [ ] 2.6 The execute pipeline: session/provider match → availability → Zod validation (422 with field errors) → `buildRequest` → `applyCursor` → `send` with a 60 s timeout → extract list items and cursor → redact → log → `ActionResult`. (CORE-5.3, 5.8, CORE-6.1, 6.4, 6.5, NFR-5)

## M3 UI
- [ ] 3.1 Layout and header: provider, environment badge (LIVE as text and colour), masked identity, Disconnect. Redirect to `/` without a session. (CORE-2.6, 2.7, NFR-3)
- [ ] 3.2 Platform list page, with the "Coming soon" state. (CORE-1)
- [ ] 3.3 Credential form, built from `credentialFields`: reveal toggle, error states, secret fields cleared on failure. (CORE-2.1–2.5)
- [ ] 3.4 Action catalog: categories, text filter, kind filter, badges, method and path, unavailable state. Performance check with 200 fake actions. (CORE-4, NFR-4)
- [ ] 3.5 `SchemaForm`: every field type in design §6, Ajv validation, server errors mapped to fields. (CORE-5.1–5.3)
- [ ] 3.6 Live request preview. (CORE-5.4)
- [ ] 3.7 Confirm dialog for write and destructive actions, with the type-to-confirm step on Live. (CORE-5.5, 5.6)
- [ ] 3.8 Run state: spinner, double submit blocked. (CORE-5.7)
- [ ] 3.9 `ResultView`: status line, JSON tree with copy, table view, error tab, request tab. (CORE-6.1–6.3, 6.5)
- [ ] 3.10 Pager: next, and previous through a stack of cursors. (CORE-6.4)
- [ ] 3.11 ID links to Get actions with the ID filled in. (CORE-6.6)
- [ ] 3.12 History drawer: last 20 runs, in memory, cleared on disconnect. (CORE-6.7)

## M4 Hardening
- [ ] 4.1 Playwright end-to-end run against the fake provider: connect → filter → run a read → page → run a write with confirmation → disconnect. Keyboard only. (NFR-2, NFR-3)
- [ ] 4.2 Security tests: no credentials in HTML, JS-readable cookies, logs or error bodies; cross-origin `POST` rejected. (CORE-3)
