# Shopify provider: Tasks

Status: Approved 2026-12-16
Implements: [requirements.md](requirements.md) · [design.md](design.md)

## M1 Phase A, read-only (branch `feat/shopify-m1-read`, needs core M9)

- [x] M1.1 Credentials: store name, store type, both credential types, help text. (SHOP-1.1–1.4, 1.6)
- [x] M1.2 Token exchange, cache and renewal; client with version, header and no redirects. (SHOP-1.4, 1.5, 5.6)
- [x] M1.3 Errors: failures with HTTP 200, codes, user errors. (SHOP-5.1–5.4; 5.5 is about writes and comes with M2.3)
- [x] M1.4 Verification, with the store type check and the no-scopes warning. (SHOP-2)
- [x] M1.5 Generator script and `generated.json` for the queries, each checked against the schema. (SHOP-3.6, 7.2)
- [x] M1.6 Actions built from `generated.json`; paging; provider registered with its logo; coverage test. (SHOP-3.1, 3.2, 3.5, 3.8, 3.9, 4.2)
- [x] M1.7 Overrides: columns, links and names for products, variants, collections, orders, customers, inventory, fulfillment and discounts; default columns for the rest. (SHOP-4.1, 4.3)
- [x] M1.8 Run a GraphQL query, with tests that a mutation or subscription is refused. (SHOP-3.7)
- [ ] M1.9 Opt-in smoke test; `.env.example` and README. With real credentials, settle design §7. (SHOP-7.3) The test is written but has not run yet: it needs a store.

## M2 Phase B, writes (branch `feat/shopify-m2-write`)

- [x] M2.1 Generator: mutations, with input objects as fieldsets. Measure the catalog's load time with all 760 actions (NFR-4); if it is over 1 second, load an action's form only when it is opened, through a core spec change first. (SHOP-3.3) Measured at under 1 second (design §4), so forms still load with the catalog.
- [x] M2.2 Products, collections, inventory, locations, publishing, metafields.
- [x] M2.3 Orders, draft orders, returns and refunds, fulfillment, shipping, payments. (SHOP-5.5)
- [x] M2.4 Customers, companies, segments, discounts, gift cards, subscriptions, marketing.
- [x] M2.5 Online store, files, markets, languages, checkout, point of sale, webhooks, bulk operations, apps, general. (SHOP-6)
- [x] M2.6 Run a GraphQL mutation. The coverage test has no gaps left. (SHOP-3.1, 3.4, 3.7)
