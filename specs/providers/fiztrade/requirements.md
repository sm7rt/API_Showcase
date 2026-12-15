# FizTrade provider: Requirements

Status: Draft
Depends on: [core requirements](../../core/requirements.md), including the additions CORE-3.8, 5.10 and 6.9

FizTrade is Dillon Gage's precious-metals trading platform. Its API is called FizConnect.

**Sources.** Dillon Gage does not publish the API reference. This spec is built from public client code (listed in [design.md](design.md#1-sources)) and from calls made with an invalid token on 2026-12-15. Facts are marked **checked** (seen in a live response) or **from client code**. No call has been made with a valid token yet.

## FIZ-1 Credentials and environments

1. THE PROVIDER SHALL ask for **API token** (secret; the value users know as `FIZTRADE_API_TOKEN`) and **Environment** (Live or Staging, default Live).
2. THE PROVIDER SHALL say in help text that Dillon Gage issues the token, through a FizConnect account at connect.fiztrade.com.
3. THE PROVIDER SHALL call `https://connect.fiztrade.com` for Live and `https://stage-connect.fiztrade.com` for Staging. Live counts as a production environment (CORE-5.6).
4. THE PROVIDER SHALL send the token as the path segment after the method name: `/FizServices/<Method>/<token>/…`. This is the only place the API accepts it (CORE-3.8).
5. THE PROVIDER SHALL NOT follow redirects, so the token in the URL never reaches another address.
6. THE PROVIDER SHALL leave the token out of the request preview, results, history, errors and logs.

## FIZ-2 Credential verification

1. THE PROVIDER SHALL verify the token with `GetSpotPriceData`, which is read-only.
2. WHEN the response is JSON without an `error` THE PROVIDER SHALL accept the token.
3. WHEN the response is `{"error": "Invalid or Expired Token"}` THE PROVIDER SHALL reject it with "Invalid or expired token for <environment>. Live and Staging may use different tokens."
4. WHEN the response is any other error THE PROVIDER SHALL reject it and show FizTrade's message.
5. THE PROVIDER SHALL show the session as "API token", with no characters of the token.

## FIZ-3 Action catalog

1. **Phase A, read-only:** the nine actions in [design.md §3](design.md#3-action-catalog): spot prices, product prices, products, images and shipping status. All are kind `read`, including those FizTrade serves over POST.
2. **Phase B, trading (not approved for build):** lock prices, execute a trade, update shipping details and clear a drop-ship hold. Phase B SHALL NOT start until its requests and responses are confirmed by Dillon Gage's documentation or by a Staging token. See [design.md §5](design.md#5-phase-b-trading).

## FIZ-4 Results

1. THE PROVIDER SHALL parse bodies as JSON whatever their content type. FizTrade labels JSON as `text/html` (checked).
2. WHEN a response is a JSON array THE PROVIDER SHALL offer it as a table.
3. THE PROVIDER SHALL show prices exactly as FizTrade returns them. They are decimal dollars, not cents.

## FIZ-5 Errors

1. WHEN a response body is an object with a non-empty `error` THE PROVIDER SHALL treat it as a failure even when the HTTP status is 200 (checked; CORE-6.9), and show the `error` text.
2. THE PROVIDER SHALL map "Invalid or Expired Token" to `invalid_credentials`, HTTP 404 to `not_found`, 429 to `rate_limited`, and every other failure to `upstream`.
3. WHEN FizTrade answers with an HTML page instead of JSON THE PROVIDER SHALL report "FizTrade returned a web page instead of data (HTTP <status>)" and not show the page. Its error pages contain server internals.

## FIZ-6 Testing

1. Unit tests SHALL cover token placement, base URLs, the refusal to follow redirects, error mapping and every action's request. A test SHALL check that the token appears nowhere in a result.
2. An opt-in smoke test SHALL run the Phase A actions when `FIZTRADE_API_TOKEN` is set, against Staging unless `FIZTRADE_ENV=live`. It is read-only.
