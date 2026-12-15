# FizTrade provider: Design

Status: Draft

## 1. Sources

| Source | Used for |
|---|---|
| [WestHillsCapital](https://github.com/WestHillsCapital/WestHillsCapital) `pricing.ts`, `fiztrade.ts` | `GetSpotPriceData`, `GetPricesForProducts`, `GetCoinImages`, `GetShippingStatus` and their response fields |
| [FizTrade-WC-Plugin](https://github.com/ankitmishra88/FizTrade-WC-Plugin) `class-fzt-api.php` | `GetProductsByMetalV2`, `GetProductCatalog`, `GetPrices`, locking and executing a trade |
| [fiztrade-api-markup-handler](https://github.com/sumon665/fiztrade-api-markup-handler) | `GetPrice`, `GetPriceCalcInfo`, both hosts |
| [dillon-gage-examples](https://github.com/dblockunity/dillon-gage-examples) | The trade, shipping-update and hold-release requests |
| Calls with an invalid token, 2026-12-15 | All nine Phase A methods exist on both hosts; the error shape; the `text/html` content type; an unknown method returns an HTML 404 |

These are other companies' clients, not documentation. Response fields below are what those clients read; real responses may hold more. The JSON tab always shows the full response.

## 2. Client

`send()` adds the token after the method name, the second path segment:

```ts
// req.path:  /FizServices/GetPrices/1EAGLE
// sent:      https://connect.fiztrade.com/FizServices/GetPrices/<token>/1EAGLE
const [, service, method, ...rest] = req.path.split('/');
const url = [BASE_URLS[env], service, method, encodeURIComponent(creds.token), ...rest].join('/');
await fetch(url, { method: req.method, redirect: 'manual', headers, body, signal });
```

- `ProviderRequest.path` never holds the token, so the preview, history and Request tab cannot show it. `secretsOf` returns the token, so any echo in a response is redacted as well.
- A redirect response is reported as an `upstream` failure.
- FizTrade sends no known request ID.

Files: `src/providers/fiztrade/{index,credentials,client,verify,errors,actions}.ts`, `public/providers/fiztrade.svg` (a plain lettermark, not Dillon Gage's logo), and one line in the registry.

## 3. Action catalog

### Phase A (read-only)

`*` = required. All are kind `read`. Paths omit the token.

| id | Name | Method & path | Input | Result |
|---|---|---|---|---|
| `spot.get` | Get spot prices | GET /FizServices/GetSpotPriceData | none | object: `goldBid`, `goldAsk`, `goldChange`, `goldChangePercent`, and the same for silver |
| `prices.get` | Get a product's tiered prices | GET /FizServices/GetPrices/{code} | `code`* | JSON; shape not seen |
| `prices.get_single` | Get a product's price | GET /FizServices/GetPrice/{code}/none | `code`* | object: `ask`, `availability`, `isActiveSell` |
| `prices.calc_info` | Get a product's premium | GET /FizServices/GetPriceCalcInfo/{code}/NONE | `code`* | object: `premium.percentAsk`, `premium.fixedAsk` |
| `prices.for_products` | Get prices for several products | POST /FizServices/GetPricesForProducts | JSON list of codes* | array: `code`, `availability`, `metalType`, `tiers.1.bid`, `tiers.1.ask` |
| `products.by_metal` | List products by metal | GET /FizServices/GetProductsByMetalV2/{metal} | `metal`*: Gold, Silver, Platinum, Palladium | array: `code`, `name`, `metalType`, `weight`, `availability`, `isActiveSell` |
| `products.catalog` | Get details for several products | POST /FizServices/GetProductCatalog | `items`*: JSON list of codes | array: `code`, `isActiveSell` |
| `products.images` | Get product images | GET /FizServices/GetCoinImages/{metal_or_code} | a metal or a product code* | array: `code`, `imageURL` |
| `shipping.status` | Get shipping status | POST /FizServices/GetShippingStatus | JSON list of confirmation numbers* | array: `confirmationNumber`, `statusDesc`, `trackingNumbers`, `shipDate`, `shipMethod` |

Notes:

- Product codes look like `1EAGLE` (1 oz Gold Eagle), `1B` (1 oz Gold Buffalo) and `SE` (1 oz Silver Eagle).
- The last segment of `GetPrice` and `GetPriceCalcInfo` is always `none` / `NONE` in the client code. Its meaning is unknown, so it is fixed.
- `Palladium` is an assumption: the client code only uses the other three metals.
- One client's comments say the API docs allow polling up to once a second. This app never polls.

## 4. Core additions

FizTrade needs three things the core can't do today. Each is optional, and Finix is unaffected. See core [design.md §6](../../core/design.md) "Array bodies, array results and failures with a 2xx status".

1. **Failure with a 2xx status** (CORE-6.9): `Provider.isFailure?(res)`. Without it, an expired token would show as a green success.
2. **Array responses** (CORE-6.3): `listPath: '$'` means the body itself is the list.
3. **Array bodies** (CORE-5.10): `ActionDef.bodyField` names the one form field whose value is sent as the whole body.

## 5. Phase B: trading

**Not approved for build.** These calls place real, binding metal orders. The details below come from client code, and the clients disagree: two send `LockPrices` an object with `transactionId` and `items`, the third sends a bare array.

| id | Method | Kind | Fields seen in client code |
|---|---|---|---|
| `trades.lock` | POST LockPrices | write | `transactionId`, `includeRetailPrices` (yes, no), `items[]` of `code`, `transactionType` (`buy` seen), `qty` (string); returns `lockToken` |
| `trades.execute` | POST ExecuteTrade | destructive | `transactionId`, `referenceNumber`, `shippingOption` (`hold`, `drop_ship`), `dropShipInfo`, `lockToken`, `traderId`; returns `confirmationNumber` |
| `shipping.update` | POST UpdateShippingInfo | write | `confirmationNumber`, `selection`, `dropShipInfo`, `traderId` |
| `shipping.clear_hold` | POST ClearDropShipHold | destructive | `confirmationNumber`, `traderId` |

Open questions for Dillon Gage:

1. The official FizConnect reference, including any methods missing here.
2. How long a price lock lasts. One client says 20 seconds. That is too short to copy a lock token into a second form and type a Live confirmation, so Phase B probably needs a single "lock, review, execute" screen, which is a core change.
3. Whether a locked price that is never executed has a cost.
4. Whether Staging needs its own token, and whether callers' IP addresses must be allow-listed.
