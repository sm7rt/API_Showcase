# Core: Tasks

Status: Approved
Implements: [requirements.md](requirements.md) · [design.md](design.md)

Each task is done when its tests pass. Tests name the requirement IDs they cover, e.g. `it('CORE-3.4 redacts the password from error bodies')`.

## M0 Project setup
- [x] 0.1 Scaffold Next.js (App Router, TypeScript strict, ESLint), Tailwind, shadcn/ui. Add Vitest, MSW and Playwright. Scripts: `dev`, `build`, `test`, `test:e2e`, `test:smoke`. (NFR-1, NFR-6)
- [x] 0.2 `.env.example` with `SESSION_SECRET`. Fail at startup if it is missing or shorter than 32 characters. Update `.gitignore`. (NFR-6)
- [x] 0.3 A logger that writes structured lines, and a lint rule banning `console.*` in `src/server/**`. (NFR-5)

## M1 Core model
- [x] 1.1 `src/core/provider.ts`: the types from design §3. (CORE-7.1, 7.2)
- [x] 1.2 `buildRequest(action, params)`: fill the path template (URL-encode values), serialize the query (skip empty values, repeat array keys), attach the body. Tests: placeholders, encoding, missing params. (CORE-5.4)
- [x] 1.3 `redact(value, secrets)` over strings and nested JSON, including the Base64 `user:pass` form. (CORE-3.4)
- [x] 1.4 `NormalizedError` helpers, plus network and timeout errors. (CORE-5.8, CORE-6.5)
- [x] 1.5 Registry and the registry check test, run against a fake provider. (CORE-7.3, 7.4)

## M2 Server
- [x] 2.1 Session module on `iron-session`: seal, unseal, 30-minute idle expiry, refresh on use. (CORE-3.2, 3.3)
- [x] 2.2 Origin check for `POST` and `DELETE`. (CORE-3.6)
- [x] 2.3 `GET /api/providers`. (CORE-1.1, 1.3)
- [x] 2.4 `POST`, `GET` and `DELETE /api/session`, with verify and a 15 s timeout. Test that credentials never appear in any response body or log line. (CORE-2.3–2.7, CORE-3.1)
- [x] 2.5 `GET /api/providers/:id/actions`: Zod → JSON Schema, plus availability. (CORE-4.1, 4.2, 4.4)
- [x] 2.6 The execute pipeline: session/provider match → availability → Zod validation (422 with field errors) → `buildRequest` → `applyCursor` → `send` with a 60 s timeout → extract list items and cursor → redact → log → `ActionResult`. (CORE-5.3, 5.8, CORE-6.1, 6.4, 6.5, NFR-5)

## M3 UI
- [x] 3.1 Layout and header: provider, environment badge (LIVE as text and colour), masked identity, Disconnect. Redirect to `/` without a session. (CORE-2.6, 2.7, NFR-3)
- [x] 3.2 Platform list page, with the "Coming soon" state. (CORE-1)
- [x] 3.3 Credential form, built from `credentialFields`: reveal toggle, error states, secret fields cleared on failure. (CORE-2.1–2.5)
- [x] 3.4 Action catalog: categories, text filter, kind filter, badges, method and path, unavailable state. Performance check with 200 fake actions. (CORE-4, NFR-4)
- [x] 3.5 `SchemaForm`: every field type in design §6, Ajv validation, server errors mapped to fields. (CORE-5.1–5.3)
- [x] 3.6 Live request preview. (CORE-5.4)
- [x] 3.7 Confirm dialog for write and destructive actions, with the type-to-confirm step on Live. (CORE-5.5, 5.6)
- [x] 3.8 Run state: spinner, double submit blocked. (CORE-5.7)
- [x] 3.9 `ResultView`: status line, JSON tree with copy, table view, error tab, request tab. (CORE-6.1–6.3, 6.5)
- [x] 3.10 Pager: next, and previous through a stack of cursors. (CORE-6.4)
- [x] 3.11 ID links to Get actions with the ID filled in. (CORE-6.6)
- [x] 3.12 History drawer: last 20 runs, in memory, cleared on disconnect. (CORE-6.7)

## M4 Hardening
- [ ] 4.1 Playwright end-to-end run against the fake provider: connect → filter → run a read → page → run a write with confirmation → disconnect. Keyboard only. (NFR-2, NFR-3)
- [ ] 4.2 Security tests: no credentials in HTML, JS-readable cookies, logs or error bodies; cross-origin `POST` rejected. (CORE-3)

## M5 Files, extra fields and sensitive fields (for Finix Phase C)

Status: Approved 2026-12-15. Design: [design.md](design.md) §6 "Files, extra fields and sensitive fields".

- [x] 5.1 `extraBodyField`: merged into the body by `buildRequest`; the named field wins.
- [x] 5.2 `sensitive`: body paths masked to their last 4 characters in the returned request and history. (CORE-3.7)
- [x] 5.3 File field (`x-widget: 'file'`) and `bodyEncoding: 'multipart'`: picker, 10 MB limit in the browser and on the server, the preview leaves out `data`. (CORE-5.9)
- [x] 5.4 Downloads: `RawResponse.file` and `ActionResult.file`, 10 MB limit, a File tab with Save. (CORE-6.8)

## M7 Query actions over POST, skip paging and form bodies (for Mailgun)

Status: Approved 2026-12-15. Design: [design.md](design.md) §6. M6 is taken by the FizTrade draft. Branch `feat/core-m7-queries`.

- [x] 7.1 The registry check allows list hints on every `read` action. (CORE-6.10)
- [x] 7.2 `nextCursor` receives the request. (CORE-6.4)
- [x] 7.3 `bodyEncoding: 'form'`, for Mailgun Phase B. (CORE-5.11)

## M8 Multi-line text and field labels (for Mailgun)

Status: Approved 2026-12-15. Design: [design.md](design.md) §6 "Multi-line text and field labels". Branch `feat/core-m8-multiline`, which also carries Mailgun M3.

- [x] 8.1 `multiline` field kind: text box, text kept as typed, blank counts as empty. Tests: field mapping, `toInput` with indentation and line breaks, Enter doesn't run the action, the label and error are tied to the box. (CORE-5.12, NFR-3)
- [x] 8.2 The label comes from the schema's `title` when there is one; request and error keys keep the parameter name. (CORE-5.13)

## M9 GraphQL actions and failures with a 2xx status (for Shopify)

Status: Approved 2026-12-16. Design: [design.md](design.md) §6 "GraphQL actions". Branch `feat/core-m9-graphql`.

- [x] 9.1 `ActionDef.graphql`: `buildRequest` sends document and variables; masking; the registry check rejects bad combinations. (CORE-5.14, 3.7)
- [x] 9.2 The preview shows the document as text. Links can fill a variable. (CORE-5.14, 6.6)
- [x] 9.3 `Provider.isFailure`: a 2xx response can be a failure, shown with its real status. Same as FizTrade's 6.3. (CORE-6.9)
- [x] 9.4 `secretsOf` is read after the call when running an action and when connecting, also when the call throws. (CORE-3.4)

## M10 Unclear outcomes of a write (for Shopify)

Needed for SHOP-5.5, which is approved. Applies to every provider. Branch `feat/shopify-m2-write`.

- [x] 10.1 The execute pipeline adds the advice to timeouts, network, server and unexpected errors of `write` and `destructive` actions. (CORE-5.15)
