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
      Accept: 'application/json',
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
- Left out on purpose: split transfers, 3-D Secure, card-present (`device`) and Level 2/3 data. They can be added later as further actions.
- **Permissions:** every action is listed for every key. Finix actions set no `availableTo` rule. When a key's role can't call an endpoint, Finix answers 403. The app returns that response as a `forbidden` result (FINIX-5.3). There is no role table to keep up to date.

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
