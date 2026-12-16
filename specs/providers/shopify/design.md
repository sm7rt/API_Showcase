# Shopify provider: Design

Status: Approved 2026-12-16
Meets: [requirements.md](requirements.md)

## 1. Sources

| Source | Used for |
|---|---|
| [Public schema endpoint](https://shopify.dev/admin-graphql-direct-proxy/2026-10) | Operations, inputs, result fields, deprecations. It needs no credentials. |
| [GraphQL Admin API](https://shopify.dev/docs/api/admin-graphql/latest) | Endpoint, header, error codes |
| [Client credentials grant](https://shopify.dev/docs/apps/build/authentication-authorization/client-credentials-grant) | Token exchange, its errors, the 24-hour lifetime |
| [Legacy custom apps](https://changelog.shopify.com/posts/legacy-custom-apps-can-t-be-created-after-january-1-2026) | Since 2026-01-01, new apps can't be created in the Shopify admin |
| [Rate limits](https://shopify.dev/docs/apps/build/apis/graphql-admin/rate-limits) | Query cost, the 1,000-point limit per query |
| [Response codes](https://shopify.dev/docs/api/usage/response-codes) | HTTP statuses, errors sent with HTTP 200 |
| [Versioning](https://shopify.dev/docs/api/usage/versioning) | `2026-10` works until 2027-10-16 |

## 2. Module layout

```
src/providers/shopify/
  index.ts  credentials.ts  token.ts  client.ts  response.ts  verify.ts  errors.ts  paging.ts
  generated.json      # one entry per operation: document, inputs, list path
  actions/            # builds ActionDefs from generated.json; overrides.ts; raw.ts
scripts/shopify-generate.mjs
public/providers/shopify.svg   # a plain lettermark, not Shopify's logo
```

Plus one line in the registry, and one new dependency, `graphql` (the reference parser). The raw query action uses it on the server, and the generator uses it to check documents.

## 3. Authentication

Two ways in, because Shopify has two kinds of app:

| App | What the user enters | How the token is found |
|---|---|---|
| Dev Dashboard (all new apps) | Client ID and secret | `POST https://<store>.myshopify.com/admin/oauth/access_token`, form-encoded, `grant_type=client_credentials` |
| Created in the admin before 2026 | Access token | Used as it is |

Every call is `POST https://<store>.myshopify.com/admin/api/2026-10/graphql.json` with `X-Shopify-Access-Token`.

- **Token cache.** `token.ts` keeps tokens in a `Map` in server memory, keyed by a SHA-256 hash of the store, client ID and secret. An entry is dropped 5 minutes before it expires. After a restart the next call exchanges again, so the session cookie doesn't change.
- **401.** With a cached token, the client drops it, exchanges once more and repeats the call once. Shopify rejects a 401 before running the operation, so this is safe for mutations.
- **Redaction.** `secretsOf` returns the client secret, the entered token and any cached token. The core reads it before the call today, which would miss a token fetched during the call; core task 9.4 moves that read after the call.
- **Where credentials go.** The store name must match `^[a-z0-9][a-z0-9-]*$` once `.myshopify.com` is removed. `fetch` uses `redirect: "error"`, because it would carry the token header to another host.
- **Store type.** `environmentOf` has to answer from the credentials alone, so the user picks the type and verification compares it with `shop.plan.partnerDevelopment`. Picking Live for a development store is allowed: it only adds safeguards.

## 4. Action catalog

The action id is the operation's name in snake case, e.g. `products`, `order`, `order_cancel`. The preview shows Shopify's own name. [operations.json](operations.json) holds every operation with its category, phase and kind, and the coverage test reads it. The kinds were assigned by rule and then checked by hand.

| Category | Read (A) | Write (B) | Destructive (B) |
|---|---|---|---|
| Subscriptions | 10 | 25 | 10 |
| Discounts | 10 | 21 | 9 |
| Gift cards and store credit | 6 | 2 | 8 |
| Companies (B2B) | 7 | 14 | 14 |
| Markets and price lists | 17 | 16 | 7 |
| Languages and translations | 5 | 3 | 2 |
| Marketing and analytics | 13 | 16 | 7 |
| Segments | 9 | 3 | 1 |
| Customers | 7 | 21 | 10 |
| Draft orders | 6 | 7 | 5 |
| Returns and refunds | 10 | 8 | 5 |
| Fulfillment | 8 | 23 | 10 |
| Shipping and delivery | 11 | 10 | 3 |
| Payments and disputes | 13 | 9 | 8 |
| Orders | 8 | 18 | 7 |
| Point of sale | 10 | 9 | 1 |
| Inventory | 10 | 18 | 7 |
| Locations | 4 | 4 | 3 |
| Collections | 8 | 6 | 2 |
| Sales channels and publishing | 7 | 6 | 3 |
| Products | 18 | 19 | 5 |
| Metafields and metaobjects | 10 | 12 | 5 |
| Online store | 26 | 21 | 15 |
| Files | 2 | 4 | 1 |
| Checkout and customer accounts | 10 | 5 | 3 |
| Webhooks | 3 | 2 | 1 |
| Bulk operations | 3 | 1 | 2 |
| Apps and access | 14 | 8 | 11 |
| Shop | 11 | 1 | 0 |
| General | 2 | 3 | 2 |
| **Total** | **278** | **315** | **167** |

### Generated queries

GraphQL has no default response: each request lists the fields it wants. Writing 760 of those by hand isn't practical, so `scripts/shopify-generate.mjs` writes them from the schema, and the result is committed. The schema itself (7 MB) isn't.

For each operation the generator selects:

- every plain field (text, number, date, choice) that isn't deprecated and needs no argument;
- one level of value objects that have no ID of their own, such as counts and SEO text; money amounts are always included;
- for lists, `nodes` and `pageInfo { hasNextPage endCursor }`;
- for mutations, the same for each returned record, plus the user errors (`field`, `message`, and `code` where there is one).

The script checks every document against the schema and writes nothing if one is invalid. One operation (`collectionConditionsSourcesByApp`) returns an object with no plain fields, so the script holds a fixed selection for it.

`overrides.ts` holds the hand-made parts: table columns, links, and plainer names for some actions. The generator holds the list of fields to leave out because they probably need another access scope (e.g. `resourcePublicationsCount` on products). The smoke test finds more of these.

A record sits under `data` and the operation's name, so the JSON tab opens one level deeper for GraphQL actions than for others, and two for mutations, which wrap the record once more.

### Inputs

| GraphQL input | Field |
|---|---|
| `ID`, `String`, `URL`, `Decimal` | text |
| `Int`, `Float` | number |
| `Boolean` | yes / no |
| `DateTime` | date-time |
| enum | select |
| HTML, body and note texts, and the query text of a bulk operation | multi-line text (CORE-5.12) |
| idempotency key | text, prefilled with a new random UUID |
| list, `JSON` | JSON editor, with the item type in the help text |
| input object | Phase A: JSON editor. Phase B: a fieldset for its own fields (ID and title first, then required, plain and JSON fields), JSON editor below that |

`first` defaults to 20 and is limited to 100. `after` is set by the pager. `last`, `before` and deprecated arguments aren't shown.

### Idempotency keys (SHOP-6.3)

14 mutations need `@idempotent(key: …)` since `2026-04`. The schema doesn't mark them; only their descriptions say so, and the generator reads that. It adds an `idempotencyKey` variable that isn't one of the mutation's own arguments. Three others take a key as a normal argument, which gets the same prefilled field.

### What mutations return

The store (`shop`), which some mutations return next to the record, is left out. The fields of the returned record are the same as for its Get action. If Shopify refuses one of them, the change was still made: the response then has both `errors` and the mutation's own answer, and the error says so (SHOP-5.7).

### Catalog size

Measured 2026-12-16 with all 762 actions: 1.6 MB, 157 KB compressed. A production build showed the whole catalog 0.3 to 0.8 seconds after opening the page, on a local machine, which is within NFR-4. Forms are therefore loaded with the catalog, as for the other providers.

### Raw query and mutation

**Run a GraphQL query** takes a multi-line query (CORE-5.12) and JSON variables. The server parses it and accepts it only when every operation in it is a `query`. A text that doesn't parse is refused with the parser's message. It has no table, because the result's shape isn't known in advance.

**Run a GraphQL mutation** works the same way and accepts exactly one `mutation`. It is always `destructive`, whatever the text does, so a live store asks for the typed confirmation. It is also the way to clear a value with `null`, because an empty form field is left out of the request. Secrets put in the variables under the names the ready-made actions use are masked; secrets written into the text are not, and the help text says so.

## 5. Paging (CORE-6.4)

`nextCursor` returns `pageInfo.endCursor` when `hasNextPage` is true. `applyCursor` sets `variables.after`. "Previous page" uses the core's stack of visited cursors.

## 6. Core additions

See core [design.md §6](../../core/design.md) "GraphQL actions".

1. **GraphQL actions** (CORE-5.14): an action carries its document, and the preview shows it as text.
2. **Links to an input** (CORE-6.6): a link can fill an input of the target action, not only a path value, since GraphQL has no path values.
3. **Failures with HTTP 200** (CORE-6.9): the same addition as in the FizTrade draft (PR #15), word for word. Whichever spec merges second drops its copy.
4. **Redaction after the call** (CORE-3.4).

The other two providers don't change.

## 7. To confirm with real credentials

1. That `shop` and `currentAppInstallation` need no access scope, so verification works for every app.
2. Whether `partnerDevelopment` is true for development stores made in the Dev Dashboard. If not, those stores can only connect as Live.
3. The exact response for a wrong client secret. The documentation describes the others, and calls without valid credentials on 2026-12-16 confirmed that an unknown store answers 404 `{"errors":"Not Found"}`.
4. Which selected fields need an extra access scope or protected customer data access.
5. The query cost of the largest lists at 100 records. It must stay under 1,000 points.
