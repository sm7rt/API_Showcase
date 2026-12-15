# Finix provider: Requirements

Status: Approved
Depends on: [core requirements](../../core/requirements.md)

Source: Finix API reference, https://docs.finix.com/api (read 2026-12-14).

## FINIX-1 Credentials and environments

1. THE PROVIDER SHALL ask for: **API username** (text, e.g. `US6RE3TRcse4wjkgDCkaLckN`), **API password** (secret), and **Environment** (Sandbox or Live, default Sandbox).
2. THE PROVIDER SHALL explain in help text where to get the keys: Finix Dashboard → Developers → API Keys. The password is shown only once, at creation.
3. THE PROVIDER SHALL call `https://finix.sandbox-payments-api.com` for Sandbox and `https://finix.live-payments-api.com` for Live. Live counts as a production environment (CORE-5.6).
4. THE PROVIDER SHALL authenticate every call with HTTP Basic auth (`username:password`), and send `Finix-Version: 2022-02-01`, `Content-Type: application/json` and `Accept: application/json`.

## FINIX-2 Credential verification

1. THE PROVIDER SHALL verify credentials with `GET /identities?limit=1`.
2. WHEN the response is 200 THE PROVIDER SHALL accept the credentials, and read the API user role from the `finix-apiuser-role` response header for display.
3. WHEN the response is 401 THE PROVIDER SHALL reject with "Invalid username or password for <environment>". When the user chose Live, the message shall add: "Sandbox and Live keys are separate".
4. WHEN the response is 403 THE PROVIDER SHALL accept the credentials with a warning: "These keys are valid but cannot list identities; some actions may fail".
5. THE PROVIDER SHALL show the username masked as its first 4 and last 3 characters (e.g. `US6R…ckN`).

## FINIX-3 Action catalog

The provider declares the actions in the [catalog in design.md](design.md#3-action-catalog). This is delivered in two phases:

1. **Phase A, read-only**: list and get actions for every resource in the catalog, kind `read`.
2. **Phase B, writes**: the curated `write` and `destructive` actions in the catalog.
3. Every list action SHALL accept `limit` (1–100, default 20) and the filters the API documents for it, and SHALL page with `after_cursor` / `before_cursor`.
4. Every action that moves money, reverses or voids a payment, cancels a subscription, or closes a settlement SHALL be kind `destructive`.
5. Amounts SHALL be entered and shown in the smallest currency unit (cents), with a hint showing the amount in major units (e.g. `1050` → `$10.50`).
6. THE PROVIDER SHALL list every action for every key, whatever the key's role. It shall not hide actions or mark them unavailable in advance. Finix decides access when the action runs (see FINIX-5.3).

## FINIX-4 Results

1. THE PROVIDER SHALL take list items from `_embedded.<resource plural>`.
2. THE PROVIDER SHALL take the next cursor from `page.next_cursor`. Finix still sends a cursor on the last page, so THE PROVIDER SHALL report no next page when `next_cursor` is `null` or the page holds fewer items than `page.limit`.
3. THE PROVIDER SHALL take the request ID from the `x-request-id` response header.
4. THE PROVIDER SHALL link these ID fields to their Get actions: `merchant`, `merchant_identity`, `identity`, `source`, `destination`, `payment_instrument`, `transfer`, `authorization`, `settlement`, `dispute`, and their `*_id` forms used by newer resources (`merchant_id`, `identity_id`, `payment_instrument_id`, `transfer_id`, `parent_transfer_id`, `authorization_id`).
5. THE PROVIDER SHALL parse response bodies as JSON whatever their content type. Finix answers with `application/vnd.finix.1.0.0+json`.

## FINIX-5 Errors

1. THE PROVIDER SHALL read error messages from `_embedded.errors[].message`, and show each `code` and `logref` beside its message.
2. THE PROVIDER SHALL map HTTP status to the core error categories: 400 → `validation`, 401 → `invalid_credentials`, 402 → `upstream` ("The card processor declined or failed the request"), 403 → `forbidden`, 404 → `not_found`, 406/422 → `validation`, 409 → `conflict`, 429 → `rate_limited`, 5xx → `upstream`.
3. WHEN Finix answers an action with 403 THE PROVIDER SHALL return it as an access-denied result: "Access denied: your API key (role `<role>`) is not allowed to perform this action", followed by Finix's own messages. The role comes from the `finix-apiuser-role` header recorded at verification. When the role is unknown, the message leaves it out.

## FINIX-6 Testing

1. Unit tests SHALL cover auth headers, base URL by environment, error mapping, cursor handling and every action's request building, using recorded response fixtures.
2. An opt-in smoke test SHALL run Phase A actions against the real Sandbox when `FINIX_SANDBOX_USERNAME` and `FINIX_SANDBOX_PASSWORD` are set. It shall never run against Live.
3. The smoke test SHALL also run every Phase C list action that needs no ID. A 403 counts as a pass (FINIX-3.6).

## FINIX-7 Full API coverage (Phase C)

Status: Draft, awaiting approval.

**Story:** As an operator, I want every operation in the Finix API available as an action, so that I never need another tool for Finix.

1. Every operation in the Finix API reference (`Finix-Version: 2022-02-01`) SHALL be reachable through at least one action. [operations.json](operations.json) lists them: 134 operations, read from the OpenAPI bundle at https://docs.finix.com/_bundle/api/index.yaml on 2026-12-15. A test SHALL fail when an operation in that list has no action.
2. WHEN one operation does clearly different jobs depending on its body (e.g. `POST /transfers` for a sale, a payout or a pull; `POST /payment_instruments` for a card, a bank account or a token) THE PROVIDER MAY split it into several actions, each with its own form and fixed fields.
3. Top-level scalar fields SHALL be form fields. Nested objects and arrays the reference documents as free-form or deep (e.g. `entity` for sellers, `split_transfers`, `additional_purchase_data`) SHALL be JSON editors validated against the field's schema.
4. Creating a payment instrument from a raw card number, or from a wallet passthrough card number, SHALL only be available on Sandbox. On Live the action is listed but unavailable, with the reason "Raw card numbers are only accepted on Sandbox. On Live, tokenize the card with Finix.js and use Create a payment instrument from a token." (PCI scope.)
5. Card numbers, security codes and bank account numbers SHALL NOT come back to the browser in the request shown with a result or kept in history. They are masked to their last 4 characters (CORE-3.7).
6. File upload actions (dispute evidence, files) SHALL take a file from the user's computer (CORE-5.9). Download actions SHALL offer the returned file to save (CORE-6.8).
7. List actions SHALL accept the filters the reference documents for them, as in FINIX-3.3.
8. The FINIX-3.4 rule for `destructive` also covers deleting, terminating, closing and releasing for settlement.

## Not in v1

Webhook signature checks (they happen on the receiving server, not in this app).
