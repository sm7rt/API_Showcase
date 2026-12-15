# Mailgun provider: Requirements

Status: Approved 2026-12-15
Depends on: [core requirements](../../core/requirements.md), including the additions CORE-5.11 and CORE-6.10

**Sources.** Mailgun's OpenAPI file and its documentation, read 2026-12-15 (listed in [design.md](design.md#1-sources)). Calls with an invalid key on the same day confirmed the US and EU hosts and the 401 body. No call has been made with a valid key yet.

## MG-1 Credentials and regions

1. THE PROVIDER SHALL ask for **API key** (secret; the value users know as `MAILGUN_API_KEY`) and **Region** (US, EU or AU, default US).
2. THE PROVIDER SHALL say in help text where to find the key (Mailgun Dashboard → Account Settings → API keys), and that domains belong to one region: the same key works in US and EU but shows different domains in each. AU is contract-only and has its own keys.
3. THE PROVIDER SHALL call `https://api.mailgun.net` for US, `https://api.eu.mailgun.net` for EU and `https://api.au.mailgun.net` for AU.
4. Every region SHALL count as a production environment (CORE-5.6). Mailgun has no separate sandbox: its "sandbox domains" live in the real account.
5. THE PROVIDER SHALL authenticate every call with HTTP Basic auth, username `api` and the key as the password.
6. WHERE an endpoint only works on the host that stores the mail (deleting scheduled mail) THE PROVIDER SHALL let the user pick one of Mailgun's three documented storage hosts. It SHALL never send the key to any other host.

## MG-2 Credential verification

1. THE PROVIDER SHALL verify the key with `GET /v4/domains?limit=1`. Every documented key role can read domains.
2. WHEN the response is 200 THE PROVIDER SHALL accept the key.
3. WHEN the response is 401 THE PROVIDER SHALL reject it with "Mailgun did not accept this API key." and add: "Domain sending keys can only send mail, so they can't be used here. Use an account API key."
4. WHEN the response is 403 THE PROVIDER SHALL accept the key with a warning: "This key is valid but cannot list domains; some actions may fail."
5. THE PROVIDER SHALL show the session as "API key", with no characters of the key.

## MG-3 Action catalog

1. Every operation in [operations.json](operations.json) marked phase `A` or `B` SHALL be reachable through at least one action. The file is a snapshot of Mailgun's OpenAPI file: 267 operations. A test SHALL fail when an operation in a delivered phase has no action, or when an action calls an operation the file doesn't list.
2. **Phase A, read-only:** 88 operations, all kind `read`. Five of them are queries Mailgun serves over POST (metrics, usage metrics, logs, tags, bounce classification). They change nothing, so they run without confirmation.
3. **Phase B, writes:** 158 operations, 96 `write` and 62 `destructive`.
4. An action SHALL be `destructive` when it deletes something, sends email, replaces a key or certificate in use, disables an account, adds a dedicated IP, or changes IP pools for every domain. Sent email cannot be recalled.
5. THE PROVIDER SHALL list every action for every key. Mailgun gives no way to read the connected key's own role, so access is decided when the action runs (MG-5.3).
6. THE PROVIDER SHALL leave out 21 operations: the 19 Mailgun marks deprecated, and 2 that need a subaccount header this app doesn't send.
7. Actions with path or query values SHALL use Mailgun's own parameter names, with help text and an example.
8. *(Draft)* Email content, template content and the unsubscribe footers SHALL be multi-line fields (CORE-5.12). Parameters with a prefix (`o:`, `t:`) SHALL have a readable label (CORE-5.13).

## MG-4 Results

1. List actions SHALL offer a table with suggested columns (CORE-6.3) and, where Mailgun pages the endpoint, "Next page" (CORE-6.4).
2. WHEN a page is empty, or the list is known to end there, THE PROVIDER SHALL report no next page. Mailgun's paging links are present even on the last page.
3. THE PROVIDER SHALL only follow a paging link that points to the same endpoint the action called, and SHALL always send it to the session's own region host.
4. THE PROVIDER SHALL link domain names, template names, mailing list addresses, route IDs and similar fields to their Get actions (CORE-6.6).

## MG-5 Errors

1. THE PROVIDER SHALL show Mailgun's `message` text (`{"message": "Invalid private key"}`), or "Mailgun returned HTTP <status>." when there is none.
2. THE PROVIDER SHALL map HTTP status to the core categories: 400 → `validation`, 401 → `invalid_credentials`, 403 → `forbidden`, 404 → `not_found`, 409 → `conflict`, 420 and 429 → `rate_limited`, 5xx → `upstream`. Mailgun uses 420 for its recipient limit on sending.
3. WHEN a connected session's action gets 401 or 403 THE PROVIDER SHALL say "Mailgun refused this action. Your key's role may not allow it.", followed by Mailgun's own message. Mailgun documents that a key without access gets an authentication error.

## MG-6 Safety of Phase B

1. Passwords the user types (SMTP credentials) SHALL be masked in the returned request and history (CORE-3.7).
2. The send action SHALL offer test mode (`o:testmode`), off by default, with help text that Mailgun then accepts the message without delivering it.

## MG-7 Testing

1. Unit tests SHALL cover auth, region hosts, error mapping, every paging style and every action's request.
2. An opt-in smoke test SHALL run the Phase A list actions when `MAILGUN_API_KEY` is set, in the region from `MAILGUN_REGION` (default `us`). Actions that need a domain run only when `MAILGUN_DOMAIN` is set. A 401, 403 or 404 counts as a pass for endpoints the plan or role may not include, but not for `domains.list`. The test is read-only.

## Not included

- Mailgun Optimize, Validate and Inspect. They are separate APIs with their own reference files.
- Acting on behalf of a subaccount.
- Domain sending keys.
