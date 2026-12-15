# Finix provider: Design

Status: Approved
Meets: [requirements.md](requirements.md)

## 1. Module layout

```
src/providers/finix/
  index.ts          # the Provider object
  client.ts         # send(): base URL, Basic auth, headers, timeout
  errors.ts         # normalizeError(), status → category
  schemas.ts        # shared Zod pieces: ids, amount, currency, tags, list query
  actions/
    transfers.ts    # one file per category, each exports ActionDef[]
    authorizations.ts
    …
  fixtures/         # recorded sandbox responses for tests
```

## 2. Client

```ts
const BASE = {
  sandbox: 'https://finix.sandbox-payments-api.com',
  live:    'https://finix.live-payments-api.com',
} as const;

async function send(req, creds, signal) {
  const url = new URL(req.path, BASE[creds.environment]);
  for (const [k, v] of Object.entries(req.query)) {
    for (const item of [v].flat()) url.searchParams.append(k, item);
  }
  const res = await fetch(url, {
    method: req.method,
    signal,
    headers: {
      Authorization: 'Basic ' + btoa(`${creds.username}:${creds.password}`),
      'Finix-Version': '2022-02-01',
      'Content-Type': 'application/json',
      // */*: the settlement queue returns 406 for application/json, and downloads are binary.
      Accept: '*/*',
    },
    body: req.body === undefined ? undefined : JSON.stringify(req.body),
  });
  return {
    status: res.status,
    headers: Object.fromEntries(res.headers),   // includes finix-apiuser-role
    body: await res.json().catch(() => null),
    requestId: res.headers.get('x-request-id') ?? undefined,
  };
}
```

- `secretsOf(creds)` returns `[creds.password, btoa(username:password)]` for redaction. The username is not secret, but it shows only masked in the UI.
- `nextCursor(res)` returns `{ next: page.next_cursor }`, or nothing when `next_cursor` is `null` or the page holds fewer items than `page.limit`. In the Sandbox, Finix sends a cursor even on the last page (checked 2026-12-14). Previous-page support uses a stack of cursors in the UI, so `prev` comes from history and not from the response.
- `applyCursor` sets `after_cursor` (or `before_cursor`) on the query.

## 3. Action catalog

Shared schemas (`schemas.ts`):

- `finixId(label, example)`: a non-empty, trimmed string. The help text shows an example ID. Older resources use two-letter prefixes (`TR` transfer, `AU` authorization, `ID` identity, `MU` merchant, `PI` payment instrument, `ST` settlement, `DI` dispute, `FE` fee). Newer ones use long prefixes (`subscription_`, `subscription_plan_`, `balance_`, `split_transfer_`, `transfer_attempt_`). So the schema does **not** reject an ID by its prefix. A wrong ID simply comes back as Finix's 404.
- `amount`: integer ≥ 1, `x-unit: 'cents'`.
- `currency`: enum, default `USD`.
- `tags`: `Record<string, string>`, rendered as the key–value editor.
- `listQuery`: `limit` (1–100, default 20), `created_at.gte`, `created_at.lte` (date-time), plus per-resource filters. `after_cursor` and `before_cursor` are set by the pager, not shown in the form.

### Phase A: read (kind `read`)

| id | Name | Method & path | List key / filters |
|---|---|---|---|
| `transfers.list` | List transfers | GET /transfers | `transfers`; `state`, `type`, `amount`, `merchant`, `idempotency_id` |
| `transfers.get` | Get a transfer | GET /transfers/{transfer_id} | |
| `transfers.reversals.list` | List refunds of a transfer | GET /transfers/{transfer_id}/reversals | `transfers` |
| `authorizations.list` | List authorizations | GET /authorizations | `authorizations`; `state`, `is_void`, `merchant` |
| `authorizations.get` | Get an authorization | GET /authorizations/{authorization_id} | |
| `identities.list` | List identities | GET /identities | `identities` |
| `identities.get` | Get an identity | GET /identities/{identity_id} | |
| `identities.merchants.list` | List an identity's merchants | GET /identities/{identity_id}/merchants | `merchants`; offset paging (`page.offset`, `page.count`), so `limit` only and no cursor pager |
| `merchants.list` | List merchants | GET /merchants | `merchants` |
| `merchants.get` | Get a merchant | GET /merchants/{merchant_id} | |
| `merchants.verifications.list` | List a merchant's verifications | GET /merchants/{merchant_id}/verifications | `verifications` |
| `payment_instruments.list` | List payment instruments | GET /payment_instruments | `payment_instruments`; `owner_identity_id`, `type` |
| `payment_instruments.get` | Get a payment instrument | GET /payment_instruments/{payment_instrument_id} | |
| `settlements.list` | List settlements | GET /settlements | `settlements`; `status` |
| `settlements.get` | Get a settlement | GET /settlements/{settlement_id} | |
| `settlements.funding_transfers.list` | List a settlement's funding transfers | GET /settlements/{settlement_id}/funding_transfers | `transfers` |
| `disputes.list` | List disputes | GET /disputes | `disputes`; `state`, `response_state` |
| `disputes.get` | Get a dispute | GET /disputes/{dispute_id} | |
| `webhooks.list` | List webhooks | GET /webhooks | `webhooks` |
| `webhooks.get` | Get a webhook | GET /webhooks/{webhook_id} | |
| `fees.list` | List fees | GET /fees | `fees`; `linked_to` |
| `fees.get` | Get a fee | GET /fees/{fee_id} | |
| `subscriptions.list` | List subscriptions | GET /subscriptions | `subscriptions` |
| `subscriptions.get` | Get a subscription | GET /subscriptions/{subscription_id} | |
| `subscription_plans.list` | List subscription plans | GET /subscription_plans | `subscription_plans` |
| `balances.list` | List balances | GET /balances | `balances` |
| `balances.entries.list` | List a balance's entries | GET /balances/{balance_id}/balance_entries | `balance_entries` |
| `users.list` | List API users | GET /users | `users` |
| `verifications.list` | List verifications | GET /verifications | `verifications` |
| `split_transfers.list` | List split transfers | GET /split_transfers | `split_transfers` |
| `transfer_attempts.list` | List transfer attempts | GET /transfer_attempts | `transfer_attempts` |

All list keys and filters above were checked against the public Sandbox on 2026-12-14. With the public Sandbox key (role `ROLE_PARTNER`), `webhooks.*` and `users.list` return 403. That's a real case for FINIX-5.3.

Default table columns for transfer-like lists: `id`, `state`, `type`, `amount`, `currency`, `created_at`. Other lists use `id`, `created_at`, plus 2–3 fields specific to the resource, recorded with each action.

### Phase B: write

Bodies checked against the Finix API reference (operation pages under https://docs.finix.com/api, `Finix-Version: 2022-02-01`).

| id | Name | Method & path | Kind | Body |
|---|---|---|---|---|
| `transfers.create` | Create a payment (sale) | POST /transfers | destructive | `merchant`, `source` (payment instrument), `amount`, `currency` (required); `idempotency_id`, `statement_descriptor` (≤ 20), `tags` |
| `transfers.refund` | Refund a transfer | POST /transfers/{transfer_id}/reversals | destructive | `refund_amount` (required, ≤ the transfer's amount). The API takes no top-level `tags` here. |
| `transfers.update_tags` | Update a transfer's tags | PUT /transfers/{transfer_id} | write | `tags` (required) |
| `authorizations.create` | Create an authorization (hold) | POST /authorizations | write | `merchant`, `source`, `amount`, `currency` (required); `idempotency_id`, `statement_descriptor`, `tags` |
| `authorizations.capture` | Capture an authorization | PUT /authorizations/{authorization_id} | destructive | `capture_amount` (required, cents, ≤ the authorized `amount`); `fee` (optional, cents, < `capture_amount`) |
| `authorizations.void` | Void an authorization | PUT /authorizations/{authorization_id} | destructive | fixed `{ "void_me": true }` (`fixedBody`, not in the form) |
| `identities.create` | Create a buyer identity | POST /identities | write | `entity`: `first_name`, `last_name` (≤ 20), `email` (≤ 100), `phone`, `personal_address` (`line1`, `line2`, `city`, `region`, `postal_code`, `country`, ISO 3-letter); `tags`. Finix makes it a `BUYER` when `identity_roles` is left out. |
| `identities.update` | Update an identity | PUT /identities/{identity_id} | write | `entity` (same fields, all optional), `tags` |
| `webhooks.create` | Create a webhook | POST /webhooks | write | `url` (required), `nickname`, `enabled_events` (JSON editor: `[{ entity, types[] }]`), `authentication` (JSON editor: `{ type: NONE \| BASIC \| BEARER, basic?, bearer? }`) |
| `webhooks.set_enabled` | Enable or disable a webhook | PUT /webhooks/{webhook_id} | write | `enabled` (required boolean) |
| `disputes.accept` | Accept a dispute | POST /disputes/{dispute_id}/accept | destructive | `note` (required) |
| `subscriptions.cancel` | Cancel a subscription | DELETE /subscriptions/{subscription_id} | destructive | none; Finix answers 204 |
| `merchants.verify` | Re-run merchant verification | POST /merchants/{merchant_id}/verifications | write | fixed `{}` (`fixedBody`) |

- `idempotency_id` uses `x-generate: 'uuid'`: the form prefills a new UUID, so submitting the same form twice cannot charge twice. Finix accepts it on transfers and authorizations.
- **Capture and void** (Finix auth-and-capture guide, https://docs.finix.com/guides/online-payments/payment-features/auth-and-captures, and the capture/void operation pages):
  - Both are `PUT /authorizations/{authorization_id}`. Only the body differs, so they are two actions.
  - Capture body: `{ "capture_amount": 150 }`. A successful capture returns 200 with `state: SUCCEEDED` and the new Transfer's ID in `transfer`, which links to `transfers.get`.
  - Void body: `{ "void_me": true }`. A successful void returns 200 with `is_void: true`. A voided authorization can't be captured.
  - `fee` defaults to 0 at Finix. It is optional and left out of the body when empty. Finix rejects a `fee` that is not less than `capture_amount` (422).
- **Seen in the Sandbox (F3.6 smoke run, 2026-12-15):**
  - Authorize → capture → refund of $1.00 returned 201, 200 and 201.
  - Refunding a capture that hasn't settled yet cancels it: the capture's DEBIT goes to `CANCELED` and the REVERSAL stays `PENDING`.
  - Finix refuses a USD charge (422) when the merchant is not in the USA, or when the merchant has no payout plan set up. These come back as validation errors with Finix's own message.
- Webhook signing: the create response includes `secret_signing_key`, which the result view shows like any other field. The user is told to store it.
- Left out of Phase B on purpose: split transfers, 3-D Secure, card-present (`device`) and Level 2/3 data. Phase C adds them.
- **Permissions:** every action is listed for every key. The only `availableTo` rule is Phase C's Sandbox-only raw card actions (FINIX-7.4). When a key's role can't call an endpoint, Finix answers 403. The app returns that response as a `forbidden` result (FINIX-5.3). There is no role table to keep up to date.

### Phase C: the rest of the API (FINIX-7)

Status: Approved 2026-12-15.

Fields come from the OpenAPI bundle (see [operations.json](operations.json)). `*` = required. "JSON" = a JSON editor validated against the reference schema. Kinds: **R** read, **W** write, **D** destructive. Every list action takes `limit` and the documented filters, with the list key and columns read from the reference response schema.

**Extended Phase B actions** (same ids, more optional fields):

| id | Added fields |
|---|---|
| `transfers.create` | `3d_secure_session`, `security_code` (sensitive), `partial_authorization`, `ip_address_v4`, `fee_profile`, `supplemental_fee` (cents); JSON: `split_transfers`, `3d_secure_authentication`, `additional_buyer_charges`, `additional_purchase_data`, `credential_on_file`, `additional_lodging_data`, `additional_motor_vehicle_rental_data` |
| `authorizations.create` | the same except `fee_profile`, `supplemental_fee` and `split_transfers` (sale only), plus JSON `additional_healthcare_data` and `receipt_options` |
| `authorizations.capture` | JSON `split_transfers` |
| `transfers.refund` | JSON `split_transfers`; `device` (card-present referenced refund) |

**New actions** (102):

| Resource | id | Method & path | Kind | Body / notes |
|---|---|---|---|---|
| 3D Secure | `three_d_secure_sessions.create` | POST /3d_secure_sessions | W | `amount`*, `currency`*, `merchant_id`*, `payment_instrument_id` or `token_id` (one required), `redirect_url`, `tags` |
| | `three_d_secure_sessions.get` | GET /3d_secure_sessions/{id} | R | |
| Balances | `balances.get` | GET /balances/{balance_id} | R | |
| | `balance_entries.get` | GET /balance_entries/{balance_entry_id} | R | |
| | `balance_adjustments.list` | GET /balance_adjustments | R | |
| | `balance_adjustments.create` | POST /balance_adjustments | D | top-up: `amount`*, `currency`* (USD), `description`*, `instrument_id`*, `processor`*, `rail`* (ACH), `type` (TOP_UP), `top_up_config_id`, generated `idempotency_id`, `tags` |
| Devices | `devices.list` | GET /devices | R | |
| | `devices.get` | GET /devices/{device_id} | R | `include_connection` (yes/no) also covers "Check Device Connection" |
| | `devices.update` | PUT /devices/{device_id} | W | `action` (ACTIVATE, CANCEL, DEACTIVATE), JSON `configuration`, `tags` |
| | `devices.metrics.list` | GET /devices/{device_id}/device_metrics | R | |
| | `merchants.devices.create` | POST /merchants/{merchant_id}/devices | W | `name`*, `model`* (enum), `serial_number`*, `description`, `integration_mode`, `app_bundle_id`, JSON `configuration`, `tags` |
| Disbursement rules | `disbursement_rules.list` | GET /disbursement_rules | R | |
| | `disbursement_rules.usages.list` | GET /disbursement_rules/current_usages | R | |
| Disputes | `disputes.update_tags` | PUT /disputes/{dispute_id} | W | `tags`* |
| | `disputes.submit` | POST /disputes/{dispute_id}/submit | W | `note`*, `amount` (cents), `refund` |
| | `disputes.adjustment_transfers.list` | GET /disputes/{id}/adjustment_transfers | R | |
| | `disputes.evidence.list` | GET /disputes/{id}/evidence | R | |
| | `disputes.evidence.upload` | POST /disputes/{id}/evidence | W | multipart `file`* |
| | `disputes.evidence.get` | GET /disputes/{id}/evidence/{evidence_id} | R | |
| | `disputes.evidence.update_tags` | PUT /disputes/{id}/evidence/{evidence_id} | W | `tags`* |
| | `disputes.evidence.delete` | DELETE /disputes/{id}/evidence/{evidence_id} | D | |
| | `disputes.evidence.download` | GET /disputes/{id}/evidence/{evidence_id}/download | R | download |
| Fees | `fees.create` | POST /fees | D | custom fee: `merchant`*, `amount`*, `currency`*, `display_name`, `tags`; fixed `fee_type`/`fee_subtype` CUSTOM |
| | `fees.update_tags` | PUT /fees/{fee_id} | W | `tags`* |
| | `fee_profiles.list` | GET /fee_profiles | R | |
| | `fee_profiles.get` | GET /fee_profiles/{id} | R | |
| | `fee_profiles.create` | POST /fee_profiles | W | `fixed_fee`, `basis_points`, `ach_fixed_fee`, `ach_basis_points`, `dispute_fixed_fee`, `card_cross_border_basis_points`, `ach_credit_return_fixed_fee`, `ach_debit_return_fixed_fee`, `charge_interchange`, `charge_dues_assessments`; the other ~100 fee fields through `extraBodyField` (JSON) |
| Files | `files.list` / `files.get` | GET /files, /files/{file_id} | R | |
| | `files.create` | POST /files | W | `type`* (enum), `linked_to`*, `display_name`, `tags` |
| | `files.upload` | POST /files/{file_id}/upload | W | multipart `file`* |
| | `files.download` | GET /files/{file_id}/download | R | download |
| | `files.external_links.list` / `.get` | GET /files/{id}/external_links[/{link_id}] | R | |
| | `files.external_links.create` | POST /files/{id}/external_links | W | `type`* (DOWNLOAD, UPLOAD, VIEW), `duration`, `tags` |
| Gateway integrations | `gateway_integrations.list` / `.get` | GET /gateway_integrations[/{id}] | R | |
| | `gateway_integrations.create` | POST /gateway_integrations | W | `type`* (CYBERSOURCE), `email`, `linked_to`, `tags` |
| Identities | `identities.create_full` | POST /identities | W | seller, recipient or sender: `type` (BUSINESS, PERSONAL), `identity_roles` (JSON), JSON `entity`*, JSON `additional_underwriting_data`, `tags` |
| | `identities.associated.list` | GET /identities/{id}/associated_identities | R | |
| | `identities.associated.create` | POST /identities/{id}/associated_identities | W | JSON `entity`* |
| | `identities.verify` | POST /identities/{id}/verifications | W | fixed `{}` |
| Merchants | `merchants.create` | POST /identities/{identity_id}/merchants | W | `processor`* (DUMMY_V1, FINIX_V1), `default_partial_authorization_enabled`, `loan_repayment`, `refunds_disabled`, `tags` |
| | `merchants.update` | PUT /merchants/{merchant_id} | W | optional switches: `processing_enabled`, `settlement_enabled`, `convenience_charges_enabled`, `rent_surcharges_enabled`, `surcharge_fees_enabled`, `level_two_level_three_data_enabled`, `loan_repayment`, `default_partial_authorization_enabled`, `disbursements_same_day_ach_pull_enabled`, `disbursements_same_day_ach_push_enabled`; `settlement_queue_mode` (MANUAL, UNSET); `tags` |
| | `merchants.terminate` | PUT /merchants/{merchant_id} | D | fixed `is_terminated: true`; JSON `termination_details`, `tags` |
| Microdeposits | `microdeposits.list` / `.get` | GET /microdeposits[/{id}] | R | |
| Onboarding forms | `onboarding_forms.create` | POST /onboarding_forms | W | JSON `merchant_processors`*, `onboarding_data`*, `onboarding_link_details`*; `tags` |
| | `onboarding_forms.get` | GET /onboarding_forms/{id} | R | |
| | `onboarding_forms.links.create` | POST /onboarding_forms/{id}/links | W | `return_url`*, `expired_session_url`*, `fee_details_url`*, `terms_of_service_url`*, `expiration_in_minutes`, `merchant_max_transaction_amount`, `merchant_ach_max_transaction_amount` |
| Compliance forms | `compliance_forms.list` / `.get` | GET /compliance_forms[/{id}] | R | |
| | `compliance_forms.complete` | PUT /compliance_forms/{id} | W | JSON `pci_saq_a`* |
| Payment instruments | `payment_instruments.create_card` | POST /payment_instruments | W | **Sandbox only** (FINIX-7.4). Fixed `type: PAYMENT_CARD`; `identity`*, `name`*, `number`* and `security_code` (sensitive), `expiration_month`*, `expiration_year`*, JSON `address`, `account_updater_enabled`, `network_token_enabled`, `tags` |
| | `payment_instruments.create_from_token` | POST /payment_instruments | W | fixed `type: TOKEN`; `identity`*, `token`*, `name`, `account_updater_enabled`, `network_token_enabled`, `attempt_bank_account_validation_check`, `tags` |
| | `payment_instruments.create_bank_account` | POST /payment_instruments | W | fixed `type: BANK_ACCOUNT`; US: `identity`*, `account_number`* (sensitive, ≤ 17), `bank_code`* (routing, ≤ 9), `account_type`* (enum), `name`, `attempt_bank_account_validation_check`, `tags` |
| | `payment_instruments.create_bank_account_ca` | POST /payment_instruments | W | fixed `type: BANK_ACCOUNT`, `country: CAN`, `currency: CAD`; `identity`*, `account_number`* (sensitive), `institution_number`* (≤ 3), `transit_number`* (≤ 5), `account_type`*, `name`, `tags` |
| | `payment_instruments.create_from_plaid` | POST /payment_instruments | W | fixed `type: BANK_ACCOUNT`, `third_party: PLAID`; `identity`*, `third_party_token`*, `name` |
| | `payment_instruments.create_wallet` | POST /payment_instruments | W | `type`* (APPLE_PAY, GOOGLE_PAY), `identity`*, `merchant_identity`*, `third_party_token`*, `name`, JSON `address`, `tags` |
| | `payment_instruments.create_wallet_passthrough` | POST /payment_instruments | W | **Sandbox only**. `type`*, `identity`*, `merchant_identity`*, `number`* (sensitive), `cryptogram`* (sensitive), `expiration_month`, `expiration_year`, `electronic_commerce_indicator_code`, `name`, JSON `address`, `tags` |
| | `payment_instruments.update` | PUT /payment_instruments/{id} | W | optional: `enabled`, `name`, `expiration_month`, `expiration_year`, `account_updater_enabled`, `network_token_enabled`, JSON `address`, `tags` |
| | `payment_instruments.verify` | PUT /payment_instruments/{id} | W | CVV, address or name check: fixed `verify_payment_card: true`; `merchant`*, `security_code` (sensitive), JSON `address`, JSON `name_verification_details` |
| | `payment_instruments.verify_microdeposits` | PUT /payment_instruments/{id} | W | fixed `verify_microdeposits: true`; `verification_code`* |
| | `payment_instruments.verify_push_to_card` | POST /payment_instruments/{id}/verifications | W | `processor`* (DUMMY_V1, FINIX_V1) |
| | `payment_instruments.history.list` | GET /payment_instruments/{id}/instrument_history | R | |
| | `apple_pay_sessions.create` | POST /apple_pay_sessions | W | `merchant_identity`, `domain`, `display_name`, `validation_url` |
| | `payment_instrument_associations.list` / `.get` | GET /payment_instrument_associations[/{id}] | R | |
| | `payment_instrument_associations.create` | POST /payment_instrument_associations | W | `merchant_id`*, `payment_instrument_id`*, `tags` |
| | `payment_instrument_associations.update` | PUT /payment_instrument_associations/{id} | W | `enabled`, `tags` |
| Receipts | `receipts.create` | POST /receipts | W | `entity_id`*, `send_receipt_to_buyer`*; JSON `requested_delivery_methods`, `items`, `amount_breakdown`, `additional_details`, `customization_details` |
| | `receipts.get` | GET /receipts/{id} | R | |
| | `receipts.delivery_attempts.list` | GET /receipts/{id}/delivery_attempts | R | |
| | `receipts.delivery_attempts.create` | POST /receipts/{id}/delivery_attempts | W | JSON `requested_delivery_methods`* |
| Settlements | `settlements.close` | PUT /settlements/{id} | D | fixed `action: STOP_ACCRUAL` |
| | `settlements.entries.list` | GET /settlements/{id}/entries | R | |
| | `settlements.entries.delete` | DELETE /settlements/{id}/entries | D | JSON `settlement_entry_ids`* (array of IDs) |
| | `settlements.fees.list` | GET /settlements/{id}/fees | R | |
| | `settlements.transfers.list` | GET /settlements/{id}/transfers | R | |
| | `settlements.transfers.delete` | DELETE /settlements/{id}/transfers | D | JSON `transfers`* (array of IDs) |
| | `settlements.funding_attempts.list` | GET /settlements/{id}/funding_transfer_attempts | R | |
| | `settlements.funding_attempts.create` | POST /settlements/{id}/funding_transfer_attempts | D | `amount` (cents), `instrument_id` |
| | `settlement_queue_entries.list` / `.get` | GET /settlement_queue_entries[/{id}] | R | |
| | `settlement_queue_entries.release` | PUT /settlement_queue_entries | D | fixed `action: RELEASE`; JSON `ids`* |
| Subscriptions | `subscriptions.create` | POST /subscriptions | D | `linked_to`* (merchant), fixed `linked_type: MERCHANT`, JSON `buyer_details`*; either `subscription_plan_id` or `amount` + `currency` + `billing_interval` + JSON `subscription_details`; `nickname`, `billing_cycle_day`, `start_subscription_at`, `end_subscription_at`, `total_billing_intervals`, `tags` |
| | `subscriptions.update` | PUT /subscriptions/{id} | W | `amount`, `billing_cycle_day`, `nickname`, `subscription_plan_id`, JSON `buyer_details`, `subscription_details`, `tags` |
| | `subscriptions.balance_entries.list` | GET /subscriptions/{id}/subscription_balance_entries | R | |
| | `subscriptions.balance_entries.create` | POST /subscriptions/{id}/subscription_balance_entries | W | fixed `type: CREDIT`; `amount`, `currency` (USD), `description`, `tags` |
| | `subscriptions.balance_entries.update_tags` | PUT /subscriptions/{id}/subscription_balance_entries/{entry_id} | W | `tags`* |
| | `subscription_plans.get` | GET /subscription_plans/{id} | R | |
| | `subscription_plans.create` | POST /subscription_plans | W | `plan_name`*, `amount`*, `currency`* (USD), `billing_interval`*, `linked_to`*, fixed `linked_type: MERCHANT`, JSON `billing_defaults`*, `nickname`, `description`, `default_total_billing_intervals`, JSON `discount_phase_defaults`, `trial_defaults`, `tags` |
| | `subscription_plans.update` | PUT /subscription_plans/{id} | W | `amount`, `description`, `nickname`, `state` (ACTIVE, INACTIVE), `update_existing_subscriptions`, `tags` |
| Transfers | `transfers.payout` | POST /transfers | D | push to a card or bank: `destination`*, `amount`*, `currency`*, `operation_key`* (PUSH_TO_CARD, PUSH_TO_ACH, PUSH_TO_SAME_DAY_ACH), `processor` (needed for ACH), `funds_flow_type`, `pull_transfer_id`, generated `idempotency_id`, `tags` |
| | `transfers.pull` | POST /transfers | D | pull from a card or bank: `source`*, `amount`*, `currency`*, `operation_key`* (PULL_FROM_CARD, PULL_FROM_ACH, PULL_FROM_SAME_DAY_ACH), `processor`, `funds_flow_type`, generated `idempotency_id`, `tags` |
| | `transfers.card_present` | POST /transfers | D | `device`*, `amount`*, `currency`*, `operation_key`* (CARD_PRESENT_SALE, CARD_PRESENT_UNREFERENCED_REFUND), `identity`, JSON `receipt_options` |
| | `transfer_attempts.get` | GET /transfer_attempts/{id} | R | |
| | `split_transfers.get` | GET /split_transfers/{id} | R | |
| Users | `users.get` | GET /users/{user_id} | R | |
| | `users.update` | PUT /users/{user_id} | W | `enabled`, `tags` |
| Verifications | `verifications.get` | GET /verifications/{id} | R | |
| Webhooks | `webhooks.update` | PUT /webhooks/{webhook_id} | W | `url`, `nickname`, `enabled`, JSON `enabled_events`, `authentication`; `generate_new_secret` with `previous_secret_active_hours` (0–24, required with it) |

Rows that name two ids (`x.list` / `.get`) are two actions. Notes:

- Odd path parameter names in the reference (`{authorization_id_void_to}`, `{device_id_connection}`, `{payment_instrument_id_verify}`) are aliases of the plain ID. The coverage test compares paths with every `{…}` treated as the same.
- `sensitive` (CORE-3.7): `number`, `security_code`, `cryptogram`, `account_number`.
- Card-present and device actions are listed for completeness; they need a Finix terminal to succeed.
- The client sends `Accept: */*`. The settlement queue answers `application/json` with 406 (checked on the Sandbox, 2026-12-15), and downloads are binary. Finix replies with hal+json either way.
- Downloads come as `application/octet-stream` with no filename. The client names them from their first bytes (PDF, PNG, JPEG, TIFF, the upload types), e.g. `download.pdf`.
- List keys the Sandbox could not confirm (no data to list), taken from the reference or its evident intent: `disputes.evidence.list` (`evidences`), `devices.metrics.list` (`device_metrics`; the reference repeats `devices`), `identities.associated.list` (`identities`), `payment_instruments.history.list` (`instrument_history_entries`), `receipts.delivery_attempts.list` (`delivery_attempts`). `disbursement_rules.*` and `gateway_integrations.list` need `linked_to`, so the smoke test skips them.

## 4. Errors

```ts
const STATUS_CATEGORY = {
  400: 'validation', 401: 'invalid_credentials', 402: 'upstream', 403: 'forbidden',
  404: 'not_found', 406: 'validation', 409: 'conflict', 422: 'validation', 429: 'rate_limited',
};
// 5xx → 'upstream'; anything else → 'unknown'
messages = body?._embedded?.errors?.map(e => `${e.message} (${e.code}, logref ${e.logref})`)
           ?? [`HTTP ${status}`];
```

## 5. Settled points

1. ~~Void and capture bodies~~ Settled: see §3 Phase B. Source: Finix auth-and-capture guide.
2. ~~Which roles can call which endpoints~~ Settled: no role gating. Every action is listed, and a 403 from Finix is shown as access denied (FINIX-5.3).
3. Still open, low impact: rate limits. They change only how 429 errors are worded.
