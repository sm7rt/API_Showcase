# Shopify provider: Requirements

Status: Approved 2026-12-16
Depends on: [core requirements](../../core/requirements.md), including the additions CORE-5.14 and CORE-6.9 and the change to CORE-6.6

Connects one Shopify store and runs operations of its **GraphQL Admin API**, version `2026-10`.

**Sources.** Shopify's public schema and documentation, read 2026-12-16 (listed in [design.md](design.md#1-sources)). No call has been made with valid credentials yet.

## SHOP-1 Credentials

1. THE PROVIDER SHALL ask for:
   - **Store**: the `myshopify.com` name, entered as `my-store` or `my-store.myshopify.com`.
   - **Store type**: Live store (default) or Development store.
   - **Client ID** and **Client secret** (secret) of an app from Shopify's Dev Dashboard, or
   - **Admin API access token** (secret), for apps created in the Shopify admin before 2026.
2. WHEN neither a client ID with its secret nor an access token is given, or both are, THE PROVIDER SHALL say so on the form, before calling Shopify.
3. THE PROVIDER SHALL say in help text where to find each value (Dev Dashboard → the app → Settings), that the app must be installed on the store, and that the client ID and secret only work for a store in the same Shopify organization as the app.
4. THE PROVIDER SHALL accept only a store name made of letters, digits and dashes, and SHALL send credentials only to `https://<store>.myshopify.com`. It SHALL NOT follow redirects.
5. WHEN a client ID and secret are used THE PROVIDER SHALL exchange them for an access token, which lasts 24 hours. It SHALL keep that token in server memory only, and get a new one before it expires or when Shopify answers 401.
6. A live store SHALL count as a production environment (CORE-5.6); a development store SHALL NOT.

## SHOP-2 Credential verification

1. THE PROVIDER SHALL verify the credentials by reading the store's name, its domain, its plan and the app's granted access scopes. This changes nothing.
2. WHEN Shopify refuses the token exchange THE PROVIDER SHALL explain the cause in plain language: wrong client ID or secret, app not installed on the store, or store in another organization.
3. WHEN Shopify answers 401 THE PROVIDER SHALL reject the credentials with "Shopify did not accept these credentials." A 404 means the store wasn't found.
4. WHEN the user picks Development store but the store isn't one THE PROVIDER SHALL reject it as the wrong environment, so a live store can't skip the live safeguards.
5. WHEN the app has no access scopes THE PROVIDER SHALL accept the credentials with a warning that most actions will fail.
6. THE PROVIDER SHALL show the store's name as the session label, with no characters of any secret.

## SHOP-3 Action catalog

1. Every operation in [operations.json](operations.json) marked phase `A` or `B` SHALL be reachable through one action. The file lists all 835 operations in Shopify's schema. A test SHALL fail when an operation in a delivered phase has no action, or when an action calls an operation the file doesn't list.
2. **Phase A, read-only:** 278 queries, all kind `read`.
3. **Phase B, writes:** 482 mutations, 315 `write` and 167 `destructive`.
4. An action SHALL be `destructive` when it deletes or disconnects something, emails a person, moves or creates money, replaces a whole record (so anything left out is lost), or can't be undone.
5. THE PROVIDER SHALL leave out the 75 operations Shopify marks deprecated.
6. Each action SHALL ask Shopify for the record's own plain fields, and SHALL leave out fields that belong to other resources. Those can need a permission the app doesn't have, and one refused field makes Shopify report an error for the whole request.
7. THE PROVIDER SHALL also offer **Run a GraphQL query** (Phase A, kind `read`) for choosing other fields. It SHALL refuse anything that isn't a query, on the server, before calling Shopify. Phase B adds **Run a GraphQL mutation** (kind `destructive`).
8. THE PROVIDER SHALL list every action for every app. Shopify's schema doesn't say which access scope an operation needs, so access is decided when the action runs (SHOP-5.3).
9. Inputs SHALL use Shopify's own argument names, with help text. ID inputs SHALL show the format, e.g. `gid://shopify/Product/123`.

## SHOP-4 Results

1. List actions SHALL offer a table with suggested columns (CORE-6.3) and "Next page" (CORE-6.4).
2. Lists SHALL ask for 20 records by default and at most 100.
3. THE PROVIDER SHALL link the ID of a product, order, customer and similar record to its Get action (CORE-6.6).

## SHOP-5 Errors

1. Shopify reports most failures with HTTP 200. THE PROVIDER SHALL treat a response as failed (CORE-6.9) when it has a top-level `errors` entry, or when a mutation returns user errors.
2. THE PROVIDER SHALL show Shopify's own messages. For user errors it SHALL name the input they are about.
3. THE PROVIDER SHALL map `ACCESS_DENIED` to `forbidden`, and say that the app may lack an access scope and where to add one.
4. THE PROVIDER SHALL map `THROTTLED` to `rate_limited`, `MAX_COST_EXCEEDED` and user errors to `validation`, and `INTERNAL_SERVER_ERROR` to `upstream`. HTTP statuses map as in the core, plus 402 and 423 (store frozen or locked) to `forbidden` with the reason.
5. WHEN a mutation fails with a server error or a timeout THE PROVIDER SHALL tell the user to check whether the change happened before running it again. Shopify says it may have.
6. THE PROVIDER SHALL never repeat a mutation by itself, except after a 401, which Shopify gives before running anything.
7. WHEN Shopify ran a mutation but refused to return part of its result THE PROVIDER SHALL say that the change was made, so the user doesn't repeat it. One refused field makes Shopify report an error for the whole request (SHOP-3.6).

## SHOP-6 Safety of Phase B

1. Access tokens that Shopify returns (storefront and delegate tokens) SHALL appear only in that action's result and in the in-memory history.
2. Payment session IDs and similar secrets the user types SHALL be masked in the returned request and history (CORE-3.7).
3. WHERE Shopify requires an idempotency key THE PROVIDER SHALL send one: a new random key in the form, which the user can change. Shopify acts on a key only once, so running the action again with the same key doesn't repeat the change. Since version `2026-04` this covers 14 inventory, location and refund mutations.

## SHOP-7 Testing

1. Unit tests SHALL cover both credential types, the token exchange and its renewal, error mapping, paging, and every action's request.
2. Every generated query SHALL be checked against Shopify's schema when it is generated.
3. An opt-in smoke test SHALL run the Phase A list actions when `SHOPIFY_STORE` and credentials are set in the environment. An access error counts as a pass, but not for the shop action. The test is read-only.

## Not included

- The REST Admin API, which Shopify calls legacy, and the Storefront, Customer Account, Partner and Payments Apps APIs.
- The OAuth install flow for other merchants' stores. Credentials come from an app the user already has.
- Uploading a file in one step. Shopify takes files through a separate upload address; Phase B covers the steps that go through the API.
- Receiving webhooks, and downloading bulk operation results.
