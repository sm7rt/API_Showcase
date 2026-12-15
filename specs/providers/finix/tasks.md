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
- [ ] F3.3 `identities.create` and `identities.update`, `merchants.verify`.
- [ ] F3.4 `webhooks.create` and `webhooks.set_enabled`.
- [ ] F3.5 `disputes.accept` and `subscriptions.cancel`.
- [ ] F3.6 Sandbox smoke test for one write flow: create an authorization → capture → refund.
