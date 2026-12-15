# Mailgun provider: Design

Status: Approved 2026-12-15
Meets: [requirements.md](requirements.md)

## 1. Sources

| Source | Used for |
|---|---|
| [OpenAPI file](https://documentation.mailgun.com/_spec/docs/mailgun/api-reference/send/mailgun.json) | The operations, parameters and response fields |
| [API overview](https://documentation.mailgun.com/docs/mailgun/api-reference/api-overview.md) | Regions, status codes, rate limits |
| [Authentication](https://documentation.mailgun.com/docs/mailgun/api-reference/mg-auth.md) | Basic auth, domain sending keys |
| [Key roles](https://documentation.mailgun.com/docs/mailgun/user-manual/api-key-mgmt/rbac-mgmt.md) | What each role can read and write |
| Calls with an invalid key, 2026-12-15 | US and EU both answer 401 `{"message":"Invalid private key"}` |

The OpenAPI file has gaps. Several responses are typed only as `string` or `object` (e.g. IP pool details), and some optional filters are marked required (e.g. `term` on suppression lists, described as a filter). Forms treat a parameter as optional when its description does. The smoke test checks this against the real API.

## 2. Module layout

```
src/providers/mailgun/
  index.ts  credentials.ts  client.ts  verify.ts  errors.ts  paging.ts  schemas.ts
  actions/            # one file per group of categories, plus coverage.test.ts
public/providers/mailgun.svg   # a plain lettermark, not Mailgun's logo
```

Plus one line in the registry. `secretsOf` returns the key and the Base64 `api:key` value.

## 3. Action catalog

Action ids are `<category>.<verb>`, e.g. `domains.list`, `bounces.get`, `templates.versions.list`. **Bold** means `destructive`. The tables come from [operations.json](operations.json), which the coverage test also reads.

### Phase A: read (88)

| Category | Operations |
|---|---|
| Messages (2) | Retrieve a stored email: `GET /v3/domains/{domain_name}/messages/{storage_key}`<br>Get messages queue status: `GET /v3/domains/{name}/sending_queues` |
| Domains (2) | Get domains: `GET /v4/domains`<br>Get domain details: `GET /v4/domains/{name}` |
| Domain Webhooks (2) | Get domain webhooks: `GET /v3/domains/{domain}/webhooks`<br>Get domain webhooks by type: `GET /v3/domains/{domain_name}/webhooks/{webhook_name}` |
| Domain Tracking (2) | Get tracking settings: `GET /v3/domains/{name}/tracking`<br>Tracking Certificate: Get certificate and status: `GET /v2/x509/{domain}/status` |
| Domain Keys (2) | List keys for all domains: `GET /v1/dkim/keys`<br>List domain keys: `GET /v4/domains/{authority_name}/keys` |
| Account Webhooks (2) | List account-level webhooks: `GET /v1/webhooks`<br>Get account-level webhook by ID: `GET /v1/webhooks/{webhook_id}` |
| Delegated DIPPs (1) | List DIPPs delegated to subaccounts: `GET /v5/accounts/subaccounts/ip_pools/all` |
| IPs (7) | Get the dedicated IP pool used for spillover for a domain: `GET /v3/ips/domain/{name}`<br>Get DIPP spillover settings for an account: `GET /v3/ips/account/settings`<br>List account IPs: `GET /v3/ips`<br>Get details about account IP: `GET /v3/ips/{ip}`<br>Get all domains of an account where a specific IP is assigned: `GET /v3/ips/{ip}/domains`<br>Return the number of IPs available to the account per its billing plan: `GET /v3/ips/request/new`<br>List account IPs - detailed view: `GET /v3/ips/details/all` |
| Dynamic IP Pools (6) | List assignable domains: `GET /v3/domains/dynamic_pools/assignable`<br>List all Dynamic IP pools: `GET /v3/dynamic_pools`<br>List all domains assigned to dynamic IP pools: `GET /v1/dynamic_pools/domains`<br>Preview domain assignment: `GET /v1/dynamic_pools/domains/{name}/preview`<br>List domain history: `GET /v1/dynamic_pools/domains/{name}/history`<br>List account history: `GET /v1/dynamic_pools/history` |
| IP Pools (3) | List dedicated IP pools of the account: `GET /v3/ip_pools`<br>Get DIPP details: `GET /v3/ip_pools/{pool_id}`<br>Get domains linked to DIPP: `GET /v3/ip_pools/{pool_id}/domains` |
| IP Address Warmup (2) | Retrieves the list of in-flight IP address warmup statuses: `GET /v3/ip_warmups`<br>Retrieves the status of an in-flight IP warmup: `GET /v3/ip_warmups/{addr}` |
| Events (1) | Retrieves a paginated list of events: `GET /v3/{domain_name}/events` |
| Metrics (2) | Query account metrics: `POST /v1/analytics/metrics`<br>Query account usage metrics: `POST /v1/analytics/usage/metrics` |
| Logs (1) | List logs: `POST /v1/analytics/logs` |
| Tags (2) | Post query to list account tags or search for single tag: `POST /v1/analytics/tags`<br>Get account tag limit information: `GET /v1/analytics/tags/limits` |
| Send Alerts (3) | List send alerts: `GET /v1/thresholds/alerts/send`<br>Get a send alert: `GET /v1/thresholds/alerts/send/{name}`<br>List account hits: `GET /v1/thresholds/hits` |
| Limits (4) | List limit thresholds for an account: `GET /v1/thresholds/limits`<br>Get a limit threshold for an account: `GET /v1/thresholds/limits/{name}`<br>List all limits for a given subaccount: `GET /v2/thresholds/limits`<br>Get parent-level limit warning settings for an account: `GET /v2/thresholds/limits-primary` |
| Alerts (4) | List events: `GET /v1/alerts/events`<br>List Alerts: `GET /v1/alerts/settings`<br>Get Slack channel: `GET /v1/alerts/slack/channels/{id}`<br>List Slack channels: `GET /v1/alerts/slack/channels` |
| Bounces (2) | Lookup bounce record: `GET /v3/{domain_name}/bounces/{address}`<br>List all bounces: `GET /v3/{domain_name}/bounces` |
| Unsubscribe (2) | Lookup unsubscribe record: `GET /v3/{domain_name}/unsubscribes/{address}`<br>List all unsubscribes: `GET /v3/{domain_name}/unsubscribes` |
| Complaints (2) | Lookup complaint record: `GET /v3/{domain_name}/complaints/{address}`<br>List all complaints: `GET /v3/{domain_name}/complaints` |
| Allowlist (2) | Lookup allowlist record: `GET /v3/{domain_name}/whitelists/{value}`<br>List allowlist records for domain: `GET /v3/{domain_name}/whitelists` |
| Routes (3) | Get all routes: `GET /v3/routes`<br>Get a route: `GET /v3/routes/{id}`<br>Match address to route: `GET /v3/routes/match` |
| Mailing Lists (6) | Get mailing lists: `GET /v3/lists`<br>Get mailing lists members: `GET /v3/lists/{list_address}/members`<br>Get a member: `GET /v3/lists/{list_address}/members/{member_address}`<br>Get a mailing list by address: `GET /v3/lists/{list_address}`<br>Get mailing lists by page: `GET /v3/lists/pages`<br>Get members by page: `GET /v3/lists/{list_address}/members/pages` |
| Domain Templates (4) | Get templates: `GET /v3/{domain_name}/templates`<br>Get all template versions: `GET /v3/{domain_name}/templates/{template_name}/versions`<br>Get template: `GET /v3/{domain_name}/templates/{template_name}`<br>Get a version: `GET /v3/{domain_name}/templates/{template_name}/versions/{version_name}` |
| Account Templates (4) | Get account-level templates: `GET /v4/templates`<br>Get all account-level template versions: `GET /v4/templates/{template_name}/versions`<br>Get an account-level template: `GET /v4/templates/{template_name}`<br>Get an account-level template version: `GET /v4/templates/{template_name}/versions/{version_name}` |
| Account Management (2) | Get webhook signing key saved on the account: `GET /v5/accounts/http_signing_key`<br>Get authorized email recipients for a sandbox domain: `GET /v5/sandbox/auth_recipients` |
| Subaccounts (3) | Get a single subaccount: `GET /v5/accounts/subaccounts/{subaccount_id}`<br>List all subaccounts: `GET /v5/accounts/subaccounts`<br>Get current custom sending limit: `GET /v5/accounts/subaccounts/{subaccount_id}/limit/custom/monthly` |
| Custom Message Limit (1) | Get current custom sending limit: `GET /v5/accounts/limit/custom/monthly` |
| Keys (1) | List Mailgun API keys: `GET /v1/keys` |
| Credentials (1) | List Mailgun SMTP credential metadata for a given domain: `GET /v3/domains/{domain_name}/credentials` |
| IP Allowlist (1) | List Mailgun account IP allowlist entries: `GET /v2/ip_whitelist` |
| Bounce Classification (1) | List statistic v2: `POST /v2/bounce-classification/metrics` |
| Forwards (2) | Get a single forward rule by ID: `GET /v3/forwards/{id}`<br>List forward rules: `GET /v3/forwards` |
| Users (3) | Get users on an account: `GET /v5/users`<br>Get a user's details: `GET /v5/users/{user_id}`<br>Get one's own user details: `GET /v5/users/me` |

Input notes:

- Dates are text fields. Mailgun's analytics endpoints take RFC 2822 dates (`Mon, 08 Jul 2024 00:00:00 -0000`), and events take epoch seconds, so the core's ISO date-time field doesn't fit. The analytics forms also offer `duration`, e.g. `1d`, which needs no dates and defaults to `1d` for logs.
- `filter`, `dimensions`, `metrics` and `events` are JSON editors. `metrics` is required, because a metrics query without any returns nothing useful.
- The OpenAPI file leaves `pagination` out of the two metrics request bodies but shows it in their responses. The forms send it. **Not yet confirmed with a real key.**
- `skip`, `page` and other paging inputs are set by the pager and not shown in the form.
- The reference documents the inputs of `GET /v1/dkim/keys` as a form body. A GET can't carry one in `fetch`, and Mailgun's own paging links put `page` in the query string, so they are sent as query parameters. **Not yet confirmed with a real key.**
- `GET /v5/accounts/http_signing_key` shows the account's webhook signing key, which is a secret. It appears only in that action's result and in the in-memory history.

### Phase B: write (158)

| Category | Operations |
|---|---|
| Messages (4) | **Send an email**: `POST /v3/{domain_name}/messages`<br>**Send an email in MIME format**: `POST /v3/{domain_name}/messages.mime`<br>**Resend an email**: `POST /v3/domains/{domain_name}/messages/{storage_key}`<br>**Delete scheduled and undelivered mail**: `DELETE /v3/{domain_name}/envelopes` |
| Domains (4) | Create a domain: `POST /v4/domains`<br>Update domain: `PUT /v4/domains/{name}`<br>Verify Domain: `PUT /v4/domains/{name}/verify`<br>**Delete a domain**: `DELETE /v3/domains/{name}` |
| Domain Webhooks (6) | Create a domain webhook: `POST /v3/domains/{domain}/webhooks`<br>Update domain webhook: `PUT /v3/domains/{domain_name}/webhooks/{webhook_name}`<br>**Delete domain webhooks by type**: `DELETE /v3/domains/{domain_name}/webhooks/{webhook_name}`<br>Update domain webhooks (v4): `PUT /v4/domains/{domain}/webhooks`<br>Create domain webhooks (v4): `POST /v4/domains/{domain}/webhooks`<br>**Delete domain webhooks (v4)**: `DELETE /v4/domains/{domain}/webhooks` |
| Domain Tracking (5) | Update click tracking settings: `PUT /v3/domains/{name}/tracking/click`<br>Update open tracking settings: `PUT /v3/domains/{name}/tracking/open`<br>Update unsubscribe tracking settings: `PUT /v3/domains/{name}/tracking/unsubscribe`<br>**Tracking Certificate: Regenerate expired certificate**: `PUT /v2/x509/{domain}`<br>Tracking Certificate: Generate: `POST /v2/x509/{domain}` |
| Domain Keys (6) | Create a domain key: `POST /v1/dkim/keys`<br>**Delete a domain key**: `DELETE /v1/dkim/keys`<br>Activate a domain key: `PUT /v4/domains/{authority_name}/keys/{selector}/activate`<br>Deactivate a domain key: `PUT /v4/domains/{authority_name}/keys/{selector}/deactivate`<br>Update DKIM authority: `PUT /v3/domains/{name}/dkim_authority`<br>Update a DKIM selector: `PUT /v3/domains/{name}/dkim_selector` |
| Account Webhooks (4) | Create an account-level webhook: `POST /v1/webhooks`<br>**Delete account-level webhooks**: `DELETE /v1/webhooks`<br>Update an account-level webhook: `PUT /v1/webhooks/{webhook_id}`<br>**Delete account-level webhook by ID**: `DELETE /v1/webhooks/{webhook_id}` |
| DKIM Security (2) | Update Automatic Sender Security DKIM key rotation for a domain: `PUT /v1/dkim_management/domains/{name}/rotation`<br>**Rotate Automatic Sender Security DKIM key for a domain**: `POST /v1/dkim_management/domains/{name}/rotate` |
| IPs (9) | Set or modify the dediciated IP pool used for spillover for a domain: `PATCH /v3/ips/domain/{name}`<br>**Remove an IP from the domain pool, unlink a DIPP or remove the domain pool**: `DELETE /v3/domains/{name}/ips/{ip}`<br>**Remove an IP from the domain pool, unlink a DIPP or remove the domain pool**: `DELETE /v3/domains/{name}/pool/{ip}`<br>Set or Modify the dedicated IP pool used for IP spillover: `PATCH /v3/ips/account/settings`<br>Assign an IP to all account domains: `POST /v3/ips/{ip}/domains`<br>**Remove an IP from all account domains**: `DELETE /v3/ips/{ip}/domains`<br>Place account IP into a dedicated IP band: `POST /v3/ips/{addr}/ip_band`<br>**Add a new dedicated IP to the account**: `POST /v3/ips/request/new`<br>Update subaccount IP assignments: `PATCH /v3/ips/subaccounts` |
| Dynamic IP Pools (9) | Enroll domain: `POST /v3/domains/{name}/dynamic_pools`<br>**Remove domain from dynamic IP pools**: `DELETE /v3/domains/{name}/dynamic_pools`<br>**Enroll all account domains**: `POST /v3/domains/all/dynamic_pools/enroll`<br>**Initialize/set IPs for all pools**: `POST /v3/dynamic_pools/all`<br>**Remove all dynamic IP pools**: `DELETE /v3/dynamic_pools/all`<br>Add IP to Dynamic IP Pool: `POST /v3/dynamic_pools/{pool_name}/{ip}`<br>Update pool IPs: `PATCH /v3/dynamic_pools/{pool_name}`<br>Override domain assignment: `PUT /v1/dynamic_pools/domains/{name}/override`<br>**Remove override**: `DELETE /v1/dynamic_pools/domains/{name}/override` |
| IP Pools (8) | Add a new DIPP to the account: `POST /v3/ip_pools`<br>**Delete the DIPP**: `DELETE /v3/ip_pools/{pool_id}`<br>Edit DIPP: `PATCH /v3/ip_pools/{pool_id}`<br>Add an IP to a DIPP: `PUT /v3/ip_pools/{pool_id}/ips/{ip}`<br>**Remove an IP from a DIPP**: `DELETE /v3/ip_pools/{pool_id}/ips/{ip}`<br>Add multiple IPs to the DIPP: `POST /v3/ip_pools/{pool_id}/ips.json`<br>Delegate DIPP to Subaccount: `PUT /v3/ip_pools/{pool_id}/delegate`<br>**Revoke DIPP from Subaccount**: `DELETE /v3/ip_pools/{pool_id}/delegate` |
| IP Address Warmup (2) | Creates a warmup plan for an IP Address: `POST /v3/ip_warmups/{addr}`<br>**Cancels the warmup plan for an IP address**: `DELETE /v3/ip_warmups/{addr}` |
| Tags (2) | Update account tag: `PUT /v1/analytics/tags`<br>**Delete account tag**: `DELETE /v1/analytics/tags` |
| Send Alerts (3) | Create a send alert for an account: `POST /v1/thresholds/alerts/send`<br>Update a send alert: `PUT /v1/thresholds/alerts/send/{name}`<br>**Delete a send alert**: `DELETE /v1/thresholds/alerts/send/{name}` |
| Limits (9) | Create a limit threshold for an account: `POST /v1/thresholds/limits`<br>Update a limit threshold for an account: `PUT /v1/thresholds/limits/{name}`<br>**Delete a limit threshold for an account**: `DELETE /v1/thresholds/limits/{name}`<br>Create a limit for an account or subaccount: `POST /v2/thresholds/limits`<br>Update a limit for an account given the metric name in the path: `PUT /v2/thresholds/limits/{metric}`<br>**Delete a limit for an account given the metric name in the path**: `DELETE /v2/thresholds/limits/{metric}`<br>Update parent-level limit warning settings for an account: `PUT /v2/thresholds/limits-primary`<br>Create parent-level limit warning settings for an account: `POST /v2/thresholds/limits-primary`<br>**Delete parent-level limit warning settings for an account**: `DELETE /v2/thresholds/limits-primary` |
| Alerts (10) | Add Alert: `POST /v1/alerts/settings/events`<br>Update Alert: `PUT /v1/alerts/settings/events/{id}`<br>**Remove Alert**: `DELETE /v1/alerts/settings/events/{id}`<br>Update Slack settings: `PUT /v1/alerts/settings/slack`<br>**Delete Slack settings**: `DELETE /v1/alerts/settings/slack`<br>**Reset Webhook Signing Key**: `PUT /v1/alerts/settings/webhooks/signing_key`<br>Test webhook: `POST /v1/alerts/webhooks/test`<br>Test message: `POST /v1/alerts/email/test`<br>Test message: `POST /v1/alerts/slack/test`<br>**Revoke Slack access token**: `DELETE /v1/alerts/slack/oauth` |
| Unsubscribe (4) | Import unsubscribe list: `POST /v3/{domain_name}/unsubscribes/import`<br>**Remove unsubscribe**: `DELETE /v3/{domain_name}/unsubscribes/{address}`<br>Add unsubscribes: `POST /v3/{domain_name}/unsubscribes`<br>**Clear all unsubscribes**: `DELETE /v3/{domain_name}/unsubscribes` |
| Bounces (4) | Import list of bounces: `POST /v3/{domain_name}/bounces/import`<br>**Remove bounce**: `DELETE /v3/{domain_name}/bounces/{address}`<br>Add bounces: `POST /v3/{domain_name}/bounces`<br>**Clear all bounces**: `DELETE /v3/{domain_name}/bounces` |
| Complaints (4) | Import complaint list: `POST /v3/{domain_name}/complaints/import`<br>**Remove complaint**: `DELETE /v3/{domain_name}/complaints/{address}`<br>Add complaints: `POST /v3/{domain_name}/complaints`<br>**Clear all complaints**: `DELETE /v3/{domain_name}/complaints` |
| Allowlist (4) | Import allowlist: `POST /v3/{domain_name}/whitelists/import`<br>**Remove entry from allowlist**: `DELETE /v3/{domain_name}/whitelists/{value}`<br>Add allowlist record: `POST /v3/{domain_name}/whitelists`<br>**Clear allowlist**: `DELETE /v3/{domain_name}/whitelists` |
| Routes (3) | Create a route: `POST /v3/routes`<br>Update a route: `PUT /v3/routes/{id}`<br>**Delete a route**: `DELETE /v3/routes/{id}` |
| Mailing Lists (8) | Create a mailing list: `POST /v3/lists`<br>Create a mailing list member: `POST /v3/lists/{list_address}/members`<br>Bulk upload members to a mailing list (JSON): `POST /v3/lists/{list_address}/members.json`<br>Bulk upload members to a mailing list (CSV): `POST /v3/lists/{list_address}/members.csv`<br>Update a mailing list member: `PUT /v3/lists/{list_address}/members/{member_address}`<br>**Delete a member**: `DELETE /v3/lists/{list_address}/members/{member_address}`<br>Update a mailing list: `PUT /v3/lists/{list_address}`<br>**Delete a mailing list**: `DELETE /v3/lists/{list_address}` |
| Domain Templates (10) | Create a template: `POST /v3/{domain_name}/templates`<br>**Delete all templates**: `DELETE /v3/{domain_name}/templates`<br>Create a template version: `POST /v3/{domain_name}/templates/{template_name}/versions`<br>Update template: `PUT /v3/{domain_name}/templates/{template_name}`<br>**Delete a template**: `DELETE /v3/{domain_name}/templates/{template_name}`<br>Update a version: `PUT /v3/{domain_name}/templates/{template_name}/versions/{version_name}`<br>**Delete a version**: `DELETE /v3/{domain_name}/templates/{template_name}/versions/{version_name}`<br>Copy a template: `PUT /v3/{domain_name}/templates/{template_name}/copy`<br>Copy a version: `PUT /v3/{domain_name}/templates/{template_name}/versions/{version_name}/copy/{new_version_name}`<br>Rename a template: `PUT /v3/{domain_name}/templates/{template_name}/rename/{new_template_name}` |
| Account Templates (10) | Create an account-level template: `POST /v4/templates`<br>**Delete all account-level templates**: `DELETE /v4/templates`<br>Create an account-level template version: `POST /v4/templates/{template_name}/versions`<br>Update an account-level template: `PUT /v4/templates/{template_name}`<br>**Delete an account-level template**: `DELETE /v4/templates/{template_name}`<br>Update an account-level template version: `PUT /v4/templates/{template_name}/versions/{version_name}`<br>**Delete an account-level template version**: `DELETE /v4/templates/{template_name}/versions/{version_name}`<br>Copy a template: `PUT /v4/templates/{template_name}/copy`<br>Copy an account-level template version: `PUT /v4/templates/{template_name}/versions/{version_name}/copy/{new_version_name}`<br>Rename a template: `PUT /v4/templates/{template_name}/rename/{new_template_name}` |
| Account Management (6) | Update variable account settings: `PUT /v5/accounts`<br>**Create or regenerate webhook signing key on an account**: `POST /v5/accounts/http_signing_key`<br>Add authorized email recipient for a sandbox domain: `POST /v5/sandbox/auth_recipients`<br>**Remove an authorized sandbox domain email recipient**: `DELETE /v5/sandbox/auth_recipients/{email}`<br>Resend account activation email to the account owner: `POST /v5/accounts/resend_activation_email`<br>Update account feature: `PUT /v5/accounts/features` |
| Subaccounts (6) | Create a subaccount: `POST /v5/accounts/subaccounts`<br>**Disable a subaccount**: `POST /v5/accounts/subaccounts/{subaccount_id}/disable`<br>Enable a subaccount: `POST /v5/accounts/subaccounts/{subaccount_id}/enable`<br>Set a custom sending limit: `PUT /v5/accounts/subaccounts/{subaccount_id}/limit/custom/monthly`<br>**Delete a custom sending limit**: `DELETE /v5/accounts/subaccounts/{subaccount_id}/limit/custom/monthly`<br>Update subaccount feature: `PUT /v5/accounts/subaccounts/{subaccount_id}/features` |
| Custom Message Limit (3) | Set a custom sending limit: `PUT /v5/accounts/limit/custom/monthly`<br>**Delete a custom sending limit**: `DELETE /v5/accounts/limit/custom/monthly`<br>Re-enable account disabled for hitting send limit: `PUT /v5/accounts/limit/custom/enable` |
| Keys (3) | Create Mailgun API key: `POST /v1/keys`<br>**Delete Mailgun API key**: `DELETE /v1/keys/{key_id}`<br>**Regenerate Mailgun Public API key**: `POST /v1/keys/public` |
| Credentials (4) | Create Mailgun SMTP credentials for a given domain: `POST /v3/domains/{domain_name}/credentials`<br>**Delete all Mailgun SMTP credentials for a domain**: `DELETE /v3/domains/{domain_name}/credentials`<br>Update Mailgun SMTP credentials: `PUT /v3/domains/{domain_name}/credentials/{spec}`<br>**Delete Mailgun SMTP credentials**: `DELETE /v3/domains/{domain_name}/credentials/{spec}` |
| IP Allowlist (3) | Update individual Mailgun account IP allowlist entry's description: `PUT /v2/ip_whitelist`<br>Add Mailgun account IP allowlist entry: `POST /v2/ip_whitelist`<br>**Delete Mailgun account IP allowlist entry**: `DELETE /v2/ip_whitelist` |
| Forwards (3) | Update a single forward rule by ID: `PUT /v3/forwards/{id}`<br>**Delete a single forward rule by ID**: `DELETE /v3/forwards/{id}`<br>Create a forward rule: `POST /v3/forwards` |

Body notes:

- Sending, templates, domains, lists and most other writes use `multipart/form-data`. Routes, v4 domain webhooks and account features use `application/x-www-form-urlencoded` (core addition 3 below). The rest use JSON. A list value is sent as a repeated field.
- The send action shows `from`, `to`, `cc`, `bcc`, `subject`, `text`, `html`, `template`, `t:variables`, `o:tag`, `o:testmode`, `o:deliverytime`, `o:tracking` and one `attachment` as fields. Everything else (other `o:` options, `h:` headers, `v:` variables) goes in an "extra fields" JSON editor through `extraBodyField`.
- CSV imports use the file field (CORE-5.9), so they are limited to 10 MB here; Mailgun accepts 25 MB.
- Adding bounces, unsubscribes and complaints sends one record per run. Mailgun's JSON form takes a bare array, which the core can't send yet; the CSV import covers many at once.
- The reference lists the inputs for creating and updating forwards and for `members.json` as query parameters, but its own examples for forwards send form fields. Those three are sent as `multipart/form-data`, which also keeps up to 1000 members out of the URL. **Not yet confirmed with a real key.**
- `PATCH /v3/ips/subaccounts` has its inputs only in its description, which says form data.
- The reference calls one field `reply_reference` when updating a mailing list, but `reply_preference` everywhere else. The app sends `reply_preference`. **Not yet confirmed.**
- `DELETE /v3/{domain_name}/envelopes` must go to the host that stores the mail. The form has a `storage_host` choice; the client uses it as the host and leaves it out of the query. The preview shows it as a query value.
- Passwords, the Slack token and the DKIM private key don't come back in the returned request: text is masked (CORE-3.7), and files keep only name, type and size (CORE-5.9).

## 4. Paging (CORE-6.4)

Mailgun pages in three ways. The cursor string records which one, and `applyCursor` reads it back:

| Style | Endpoints | Cursor | No next page when |
|---|---|---|---|
| Link | events, suppressions, templates, member pages, forwards, DKIM keys | `link:` + path and query of `paging.next` | the page is empty, or there is no link |
| Skip | domains, routes, lists, credentials, users, subaccounts, IP details; `pagination.skip` in the body for metrics and tags | `skip:` + next offset | offset reaches the total, or the page is shorter than its limit |
| Token | logs | `token:` + `pagination.next`, sent as `pagination.token` in the body | the page is empty, or there is no token |

The cursor passes through the browser, so `applyCursor` doesn't trust it. A link cursor must have the same path as the request, or, for events only, that path plus the page token as one more segment. Anything else is dropped and the first page is returned. Only the path and query are used, never the host.

## 5. Core additions

Each is optional, and Finix is unaffected. See core [design.md §6](../../core/design.md) "Query actions over POST, skip paging and form bodies".

1. **List results from POST queries** (CORE-6.10): the registry check allows list hints on any `read` action instead of only on `GET`.
2. **Skip paging** (CORE-6.4): `nextCursor` also receives the request, because some Mailgun responses don't repeat the offset and limit.
3. **Form-encoded bodies** (CORE-5.11, Phase B only): `bodyEncoding: 'form'`.

### Multi-line fields and labels (MG-3.8)

Status: Approved 2026-12-15. Needs core M8.

| Multi-line field | Actions |
|---|---|
| `text`, `html` | Send an email |
| `template` (the content) | Create a template, create a version and update a version, for domain and account templates. Not the send actions' `template`, which is a template's name. |
| `text_footer`, `html_footer` | Update unsubscribe tracking |

| Parameter | Label |
|---|---|
| `t:variables` | Template variables |
| `o:tag` | Tags |
| `o:testmode` | Test mode |
| `o:deliverytime` | Delivery time |
| `o:tracking` | Tracking |

Labels apply to both send actions. Test mode stays off by default (MG-6.2).

## 6. To confirm with a real key

1. Whether a key whose role lacks access gets 401 or 403. MG-5.3 covers both.
2. What a domain sending key gets from `GET /v4/domains`. If it is 403, MG-2.4 would accept the key with a warning, and only the send actions would work.
3. The responses the OpenAPI file doesn't describe, and the DKIM keys and metrics `pagination` inputs above.
4. The shape of `GET /v3/ips/details/all`. The schema puts `address` on each item, but the example nests it under `GroupedAccountIP`. The table follows the schema.
