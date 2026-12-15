# Finix provider: Tasks

Status: Approved
Implements: [requirements.md](requirements.md) · [design.md](design.md)
Needs: core tasks M1 and M2 (M3 for manual testing in the UI)

## F1 Provider foundation
- [x] F1.1 Credential fields and schema, environments (Live is production), username masking. (FINIX-1.1–1.3, FINIX-2.5)
- [x] F1.2 `client.send`: base URL by environment, Basic auth, `Finix-Version: 2022-02-01`, JSON headers, request ID and role headers. MSW tests for both environments. (FINIX-1.3, 1.4, FINIX-4.3)
- [x] F1.3 `verify` through `GET /identities?limit=1`, covering the 200, 401 (with the Live hint), 403 (warning) and network-error cases. (FINIX-2)
- [x] F1.4 `normalizeError` and the status → category table, including the 403 access-denied message with and without a known role. (FINIX-5)
- [x] F1.5 `nextCursor` and `applyCursor`. (FINIX-3.3, FINIX-4.2)
- [x] F1.6 Shared schemas: prefixed ids, amount in cents, currency, tags, list query. (FINIX-3.3, 3.5)
- [x] F1.7 Register Finix in `src/providers/index.ts`. Add the logo. The registry check test passes. (CORE-7.3)

## F2 Phase A: read actions
- [x] F2.1 Transfers and authorizations actions, with fixtures and request-building tests. (FINIX-3.1)
- [x] F2.2 Identities, merchants, verifications.
- [x] F2.3 Payment instruments, settlements, disputes.
- [x] F2.4 Webhooks, fees, subscriptions, subscription plans, balances, users, split transfers, transfer attempts.
- [x] F2.5 Table columns and ID links for every list action. (FINIX-4.1, 4.4)
- [x] F2.6 Opt-in sandbox smoke test over every Phase A list action. It refuses to run against Live. (FINIX-6.2)

## F3 Phase B: write actions
- [x] F3.0 Settle the open points in design §5: capture and void bodies confirmed, no role gating.
- [x] F3.1 `transfers.create` with a generated `idempotency_id`, `transfers.refund`, `transfers.update_tags`. Core support first: `fixedBody` and `x-generate: 'uuid'` (core design §3, §6). (FINIX-3.2, 3.4)
- [x] F3.2 `authorizations.create`, `.capture` (`capture_amount`, optional `fee`), `.void` (`fixedBody: { void_me: true }`). A test checks that two actions sharing one path send different bodies.
- [x] F3.3 `identities.create` and `identities.update`, `merchants.verify`.
- [x] F3.4 `webhooks.create` and `webhooks.set_enabled`.
- [x] F3.5 `disputes.accept` and `subscriptions.cancel`.
- [x] F3.6 Sandbox smoke test for one write flow: create an authorization → capture → refund.

## F4 Phase C: the rest of the API (FINIX-7)

Status: Draft, awaiting approval. Needs core M5. Catalog: [design.md](design.md) §3 Phase C.

- [ ] F4.0 Coverage test against [operations.json](operations.json). It lists the operations still without an action as known gaps; the list must only shrink, and is empty after F4.8. (FINIX-7.1)
- [ ] F4.1 Multipart upload and file download in the Finix client (`FormData`; binary responses by content type).
- [ ] F4.2 Payments: the extended `transfers.create`, `authorizations.create` / `.capture`, `transfers.refund`; `transfers.payout`, `.pull`, `.card_present`; 3D Secure sessions; `transfer_attempts.get`, `split_transfers.get`.
- [ ] F4.3 Payment instruments: the seven create actions (raw card and passthrough Sandbox only, FINIX-7.4), update, verify, verify microdeposits, push-to-card check, history; Apple Pay sessions; instrument associations; microdeposits. (FINIX-7.4, 7.5)
- [ ] F4.4 Identities and merchants: `identities.create_full`, associated identities, `identities.verify`, `merchants.create`, `.update`, `.terminate`; onboarding and compliance forms.
- [ ] F4.5 Settlements and money movement: close, entries, fees, transfers, funding attempts, the settlement queue; balances, balance entries and adjustments; fees, fee profiles; disbursement rules.
- [ ] F4.6 Disputes and files: update, submit, adjustment transfers, evidence (upload, get, update, delete, download); files and external links. (CORE-5.9, 6.8)
- [ ] F4.7 Devices, gateway integrations, receipts, subscriptions (create, update, balance entries), subscription plans, users, verifications, `webhooks.update`.
- [ ] F4.8 The coverage test has no gaps left. The Sandbox smoke test runs every new list action that needs no ID. (FINIX-6.3, 7.1)

