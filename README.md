# API Showcase

Pick a platform, enter its API keys, browse every action those keys allow, run one and see the result. Finix, Mailgun and Shopify are supported today; more platforms plug in as provider modules (see `specs/`).

## Run it

Requires Node 22.22.2 or later.

```bash
npm install
cp .env.example .env.local
# put a random 32+ character value in SESSION_SECRET, e.g. from: openssl rand -base64 32
npm run dev
```

Open http://localhost:3000, choose **Finix**, and connect with Sandbox keys.

If you don't have Finix keys yet, Finix's API reference (https://docs.finix.com/api, "Authentication") publishes a public Sandbox username and password for testing.

For **Mailgun**, use an account API key (Mailgun Dashboard → Account Settings → API keys) and pick the region your domains are in. Mailgun has no separate sandbox, so every action runs on the real account: emails are really sent and deletions are final. Actions that send or delete ask you to type the region first. To try a send without delivering it, set **Test mode** to `yes`.

For **Shopify**, enter the store's `myshopify.com` name and the credentials of an app installed on it:

- **Client ID and secret**, from Shopify's Dev Dashboard (your app → Settings). The app and the store must belong to the same Shopify organization. This is the way for any app created since January 2026.
- **Access token**, for an app created in the Shopify admin before that.

The app can only do what its access scopes allow. If an action is refused, add the scope it names to the app and approve it on the store. On a live store, changes are real: deleting, refunding, charging or emailing customers asks you to type `live` first. Try changes on a development store.

Your keys are checked against the platform, then kept only in an encrypted, HttpOnly session cookie. They are never stored or logged. The session ends after 30 minutes without activity or when you close the browser.

## Tests

| Command | What it runs |
|---|---|
| `npm test` | Unit, server and UI tests |
| `npm run test:e2e` | Browser tests (Playwright) |
| `FINIX_SANDBOX_USERNAME=… FINIX_SANDBOX_PASSWORD=… npm run test:smoke` | Read-only checks against the real Finix Sandbox |
| …plus `FINIX_SANDBOX_WRITES=1 FINIX_SANDBOX_MERCHANT=MU… FINIX_SANDBOX_SOURCE=PI…` | Also authorizes, captures and refunds $1.00 of Sandbox test money |
| `MAILGUN_API_KEY=… MAILGUN_REGION=us MAILGUN_DOMAIN=mg.example.com npm run test:smoke` | Read-only checks against a real Mailgun account (region and domain are optional) |
| `SHOPIFY_STORE=my-store SHOPIFY_CLIENT_ID=… SHOPIFY_CLIENT_SECRET=… npm run test:smoke` | Read-only checks against a real Shopify store (or use `SHOPIFY_ACCESS_TOKEN=…`) |

Shopify's queries are generated. For a new API version, update the version, source address and operations in `specs/providers/shopify/operations.json`, then run `node scripts/shopify-generate.mjs`.

## How it's built

Spec-driven: `specs/` holds the requirements, design and task list for the core app and for each provider. Start with [specs/README.md](specs/README.md).
