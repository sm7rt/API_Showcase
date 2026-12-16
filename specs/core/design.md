# Core: Design

Status: Approved
Meets: [requirements.md](requirements.md)

## 1. Stack

| Concern | Choice | Why |
|---|---|---|
| App | Next.js (App Router) + TypeScript, strict | One deployable holds the UI and the server proxy. Provider calls must run server-side: the keys stay off the browser, and provider APIs (Finix included) are not documented as allowing browser CORS calls. |
| Schemas | Zod 4 | One schema validates input on the server (CORE-5.3) and becomes JSON Schema (`z.toJSONSchema`) for form rendering (CORE-5.1). |
| Session | `iron-session` (sealed, encrypted cookie) | Keeps credentials out of browser JS (CORE-3.2) without a database (CORE-3.1). |
| UI | Tailwind CSS + shadcn/ui (Radix primitives) | Accessible primitives (NFR-3) for dialogs, tabs, comboboxes. |
| Tests | Vitest + MSW for unit and route tests, Playwright for end to end | MSW mocks provider HTTP (NFR-2). |

## 2. Architecture

```
Browser (React)                Next.js server                         Provider API
──────────────                 ──────────────                         ────────────
Platform list  ──GET──▶  /api/providers
Credential form ─POST─▶  /api/session ──▶ provider.verify(creds) ──▶  e.g. GET /identities?limit=1
                         ◀── Set-Cookie (sealed creds)
Action catalog ──GET──▶  /api/providers/:id/actions
Action runner ──POST──▶  /api/providers/:id/actions/:actionId/execute
                         │ unseal cookie → validate params (Zod)
                         │ provider.execute(action, params, creds) ──▶ HTTP call
                         ◀── ActionResult (redacted)
```

The browser never holds credentials after the credential form is submitted. Every provider call goes through `execute`.

## 3. Provider interface (CORE-7)

```ts
// src/core/provider.ts
export type ActionKind = 'read' | 'write' | 'destructive';
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface CredentialField {
  name: string;               // key in the credentials object
  label: string;
  type: 'text' | 'secret' | 'select';
  options?: { value: string; label: string }[];
  required: boolean;
  help?: string;
}

export interface EnvironmentDef {
  id: string;                 // 'sandbox' | 'live'
  label: string;
  production: boolean;        // drives CORE-5.6 and the Live banner
}

export interface ActionDef<P extends z.ZodTypeAny = z.ZodTypeAny> {
  id: string;                 // unique within the provider, e.g. 'transfers.list'
  name: string;               // 'List transfers'
  description: string;
  category: string;           // 'Transfers'
  kind: ActionKind;
  method: HttpMethod;
  path: string;               // '/transfers/{transfer_id}'
  params: {                   // each a z.object(); omit when empty
    path?: z.ZodObject<any>;
    query?: z.ZodObject<any>;
    body?: z.ZodTypeAny;
  };
  /** Body fields the action always sends, not shown in the form, e.g. { void_me: true }.
      buildRequest merges them over the user's body; they appear in the request preview. */
  fixedBody?: Record<string, unknown>;
  result?: {
    listPath?: string;        // where the array is, e.g. '_embedded.transfers'
    columns?: { key: string; label: string }[];   // CORE-6.3
    pagination?: 'cursor';    // CORE-6.4
    links?: { field: string; actionId: string; param: string }[]; // CORE-6.6
  };
  availableTo?: (session: SessionInfo) => { ok: true } | { ok: false; reason: string }; // CORE-4.4
}

export interface VerifyResult {
  ok: boolean;
  error?: NormalizedError;
  info?: SessionInfo;          // non-secret facts to show, e.g. masked username, role
}

export interface SessionInfo {
  environment: string;
  label: string;               // e.g. 'US6R…ckN'
  attributes: Record<string, string>; // e.g. { role: 'ROLE_MERCHANT' }
}

export interface ProviderRequest {
  method: HttpMethod;
  path: string;                // filled-in path
  query: Record<string, string | string[]>;
  body?: unknown;
}

export interface RawResponse {  // what send() returns
  status: number;              // HTTP status; network failures and timeouts throw instead
  headers: Record<string, string>; // lower-cased header names
  body: unknown;               // parsed JSON, or null when the body is empty or not JSON
  requestId?: string;          // provider's request id, if it sends one (CORE-6.1)
}

export interface Provider<C = Record<string, string>> {
  id: string;                  // URL-safe: 'finix'
  name: string;
  description: string;
  logo: string;                // path under /public
  available: boolean;          // CORE-1.4
  credentialFields: CredentialField[];
  credentialsSchema: z.ZodType<C>;
  environments: EnvironmentDef[];
  environmentOf(creds: C): EnvironmentDef;
  verify(creds: C, signal: AbortSignal): Promise<VerifyResult>;
  actions: ActionDef[];
  send(req: ProviderRequest, creds: C, signal: AbortSignal): Promise<RawResponse>;
  normalizeError(res: RawResponse, session: SessionInfo): NormalizedError; // session gives e.g. the role for 403 messages
  nextCursor?(res: RawResponse): { next?: string; prev?: string }; // CORE-6.4
  applyCursor?(req: ProviderRequest, cursor: { after?: string; before?: string }): ProviderRequest;
  secretsOf(creds: C): string[];  // values to redact, CORE-3.4
}
```

The core, not each provider, builds the request from an `ActionDef` (`buildRequest(action, params)`: fill the path template, serialize the query, attach the body). A provider only implements `send`, which adds the base URL, auth and headers and does the HTTP call. This keeps action definitions declarative, so the request preview (CORE-5.4) and execution use the same code.

### Registry

```ts
// src/providers/index.ts
export const providers: Provider[] = [finix];
```

A registry test (CORE-7.4) loops over every action and checks: unique ids; each `{placeholder}` in `path` has a matching key in `params.path` and the other way round; `z.toJSONSchema` succeeds on each schema; `listPath`, `columns` and `pagination` appear only on `read` actions (CORE-6.10).

## 4. Sessions and credential safety (CORE-2, CORE-3)

- `POST /api/session` body `{ providerId, credentials }`:
  1. Parse with `provider.credentialsSchema`.
  2. `provider.verify(creds)` with a 15 s timeout.
  3. On success, seal `{ providerId, creds, info, lastSeen }` with `iron-session` into cookie `apishow_session`: `HttpOnly`, `Secure` (except on localhost), `SameSite=Strict`, `Path=/`, no `Max-Age` (dies with the browser, CORE-3.3).
  4. Return `{ providerId, info }`. Credentials never come back.
- Every authenticated route unseals the cookie, rejects it when `now - lastSeen > 30 min` (CORE-3.3), and re-seals with a new `lastSeen`.
- `DELETE /api/session` clears the cookie (CORE-2.7).
- `GET /api/session` returns `{ connected, providerId?, info? }`.
- **Origin check (CORE-3.6):** state-changing routes (`POST`, `DELETE`) reject requests whose `Origin` header is absent or not the app's own origin. Together with `SameSite=Strict` this blocks CSRF.
- **Redaction (CORE-3.4):** `redact(value, provider.secretsOf(creds))` replaces every occurrence of each secret, and of its Base64 `user:pass` form, with `••••` in any string or nested JSON before it leaves the server or reaches a log.
- **Logging (NFR-5):** one structured line per run: `{ provider, action, status, durationMs, requestId }`. A lint rule bans `console.log` in `src/server/**`. Use the logger.
- Cookie size: Finix credentials are well under the 4 KB cookie limit. A future provider with large credentials (e.g. OAuth tokens) would move to a server-side in-memory store keyed by a random session ID. The interface does not change.

## 5. API routes

| Method & path | Purpose | Requirement |
|---|---|---|
| `GET /api/providers` | `[{ id, name, description, logo, available, credentialFields, environments }]` | CORE-1 |
| `POST /api/session` | Verify credentials, start a session | CORE-2.3–2.5 |
| `GET /api/session` | Current session info | CORE-2.6 |
| `DELETE /api/session` | Disconnect | CORE-2.7 |
| `GET /api/providers/:id/actions` | Serialized catalog: each action with JSON Schema params and `availability` | CORE-4 |
| `POST /api/providers/:id/actions/:actionId/execute` | Body `{ params, cursor? }` → `ActionResult` | CORE-5, CORE-6 |

```ts
type ActionResult = {
  ok: boolean;
  status: number;              // 0 for network error or timeout
  durationMs: number;
  requestId?: string;
  request: ProviderRequest;    // as sent, for the preview/history; no credentials
  data?: unknown;              // parsed JSON body, redacted
  items?: unknown[];           // when result.listPath is set
  cursor?: { next?: string; prev?: string };
  error?: NormalizedError;
};

type NormalizedError = {
  category: 'invalid_credentials' | 'forbidden' | 'not_found' | 'validation'
          | 'conflict' | 'upstream' | 'rate_limited' | 'timeout' | 'network' | 'unknown';
  messages: string[];          // plain language
  raw?: unknown;               // provider body, redacted
};
```

The execute route checks that the session's `providerId` matches `:id`, and that `availableTo` allows the action. Otherwise it returns 403.

## 6. UI

### Routes

| Route | Screen |
|---|---|
| `/` | Platform list (cards) |
| `/connect/[provider]` | Credential form |
| `/[provider]` | Action catalog: categories on the left, filter bar, action list |
| `/[provider]/[actionId]` | Action runner: form, request preview and result; history drawer |

A layout header shows provider, environment badge (Live in red with the text "LIVE", NFR-3) and masked identity, with a Disconnect button. Routes under `/[provider]` redirect to `/` when there is no session.

### Schema-driven form (CORE-5.1, 5.2)

`<SchemaForm schema={jsonSchema} />` maps JSON Schema to fields:

| JSON Schema | Field |
|---|---|
| `string` | text input |
| `string` + `x-widget: 'multiline'` | multi-line text box, sent as typed |
| `string` + `enum` | select |
| `string` + `format: date-time` | date-time input (sent as ISO 8601) |
| `integer` / `number` | number input; `x-unit: 'cents'` shows a currency hint |
| `boolean` | switch |
| `object` with `additionalProperties: string` | key–value editor (tags) |
| `object` with known properties | fieldset, nested up to 2 levels |
| deeper, `oneOf`, or `x-widget: 'json'` | JSON editor, validated against the schema |
| `string` + `x-generate: 'uuid'` | text input prefilled with a new random UUID (e.g. idempotency IDs) |

Path and query parameters appear as separate sections above the body. Field descriptions come from `.describe()` on the Zod schema.

Validation runs client-side with the JSON Schema through Ajv, and server-side with the original Zod schema. Server errors map back to fields by path.

### Confirmation (CORE-5.5, 5.6)

- `write`: a dialog with the request preview and "Run".
- `destructive`: the same dialog, red. When `environment.production`, the Run button stays disabled until the user types the environment id (`live`).

### Results (CORE-6)

Tabs: **Table** (only for list results), **JSON** (collapsible tree, copy), **Request** (what was sent), **Error** (on failure). A status line shows the badge, HTTP status, duration and request ID. ID links come from `result.links`. History lives in a React context (CORE-6.7) and is cleared on disconnect.

### Files, extra fields and sensitive fields (CORE-3.7, 5.9, 6.8)

Status: Approved 2026-12-15, for Finix Phase C. Four additions to `ActionDef`, all optional:

```ts
/** Body is sent as multipart/form-data instead of JSON. */
bodyEncoding?: 'json' | 'multipart';
/** A body key holding an object whose fields are merged into the body's top level,
    for endpoints with many rarely used fields (e.g. Finix fee profiles). */
extraBodyField?: string;
/** Body paths masked to their last 4 characters in the returned request (CORE-3.7). */
sensitive?: string[];
/** The response is a file, not JSON (CORE-6.8). */
download?: true;
```

- **File field (CORE-5.9).** `x-widget: 'file'` on a string field. The browser reads the picked file and sends `{ name, type, size, data }` with `data` in base64, at most 10 MB. The size is checked in the browser and again on the server. `buildRequest` passes it through unchanged. The provider's `send` builds `FormData` when `bodyEncoding` is `multipart`. The preview and the returned request show `{ name, type, size }` without `data`.
- **Extra fields.** `buildRequest` merges the `extraBodyField` object into the body and drops the key. It does this in the browser preview and on the server, so both show the same body. A named field wins over the same key in the extra object.
- **Sensitive fields (CORE-3.7).** After the call, the execute pipeline replaces each `sensitive` path in `result.request.body` with `••••` plus the value's last 4 characters. The log never includes bodies, as before.
- **Downloads (CORE-6.8).** `RawResponse.file` carries `{ name, type, size, data }` (base64, the same shape as an upload) when the action sets `download`. The pipeline refuses files over 10 MB with an `upstream` error. `ActionResult.file` carries the same fields to the browser. The result view shows a **File** tab with name, type, size and a **Save** button that downloads from a Blob URL. History keeps the file without `data` (20 files of 10 MB would be too much memory), so it can show what came back but not save it.

### Query actions over POST, skip paging and form bodies (CORE-5.11, 6.4, 6.10)

Status: Approved 2026-12-15, for Mailgun. Three additions:

```ts
// Provider: also receives the request, for APIs that page by offset. Existing providers ignore it.
nextCursor?(res: RawResponse, req: ProviderRequest): { next?: string; prev?: string };
// ActionDef: 'form' sends application/x-www-form-urlencoded.
bodyEncoding?: 'json' | 'multipart' | 'form';
```

- **List hints.** The registry check allows `listPath`, `columns` and `pagination` on any action of kind `read`, so a query served over POST gets a table and paging too (§3).
- **`nextCursor`.** The execute pipeline passes the request as sent, after `applyCursor`. `applyCursor` may change the path, query or body.
- **Path values.** `buildRequest` refuses `.` and `..` as a path value. URL parsers resolve them even when encoded, so "delete one item" could reach the "delete all" endpoint.
- **`form`.** `buildRequest` sets `encoding: 'form'` and the provider's `send` encodes the body. The preview labels it, as it does multipart.

### Multi-line text and field labels (CORE-5.12, 5.13)

Status: Approved 2026-12-15, for Mailgun. `ActionDef` and the provider interface don't change; both additions are metadata on a Zod field:

```ts
text: z.string().refine((s) => s.trim() !== "").optional()
  .describe("Plain text content").meta({ "x-widget": "multiline" }),
"o:testmode": z.enum(["yes"]).optional().meta({ title: "Test mode" }),
```

- **Multi-line field (CORE-5.12).** `x-widget: 'multiline'` on a `string` property becomes a new field kind, `multiline`: a full-width, resizable text box in a monospace font. Enter adds a line; it doesn't run the action.
- **Text as typed.** `toInput` trims one-line text today. It leaves `multiline` text alone, and leaves the field out when it holds only blank space. The server sends what Zod returns, so these fields must not use `.trim()` in their schema; otherwise the preview and the sent request would differ. They refuse blank text with a check instead.
- **Line breaks.** The browser gives `\n`. JSON and URL-encoded bodies send it unchanged. `multipart/form-data` encoding turns it into `\r\n`, which is also what email uses.
- **Preview.** It stays JSON, so a line break shows as `\n`.
- **Labels (CORE-5.13).** Zod's `title` becomes JSON Schema `title`, and the form uses it before `labelFor(name)`. The preview, the request and error keys keep the parameter's own name, so the user can still match a field to the provider's documentation.

Existing fields don't change unless their action opts in. No Finix action does so here.

### GraphQL actions (CORE-3.4, 5.14, 6.6, 6.9)

Status: Approved 2026-12-16, for Shopify. Two optional additions:

```ts
// ActionDef: the GraphQL document to send. The body schema describes its variables.
graphql?: string;
// Provider: true when a 2xx response is really a failure, e.g. {"errors": [...]}.
isFailure?(res: RawResponse): boolean;
```

- **`graphql` (CORE-5.14).** The form shows the variables as ordinary body fields. `buildRequest` sends `{ query: <document>, variables: <form values> }`, in the browser preview and on the server. It can't be combined with `fixedBody`, `extraBodyField` or another `bodyEncoding`; the registry check rejects that. `sensitive` paths start at the variables, as they do in the form.
- **Preview.** When the body holds only a `query` text and `variables`, the preview shows the document with its line breaks, then the variables as JSON. That covers a query the user wrote too.
- **Links (CORE-6.6).** `ResultLink.param` may name a top-level body field of a target action that has `graphql`. The action page already fills body fields from the address, so only the registry check changes.
- **`isFailure` (CORE-6.9).** The execute pipeline treats a result as ok when the status is 2xx and `isFailure` is absent or false. Otherwise it calls `normalizeError`. `ActionResult.status` keeps the real status, so a failure can show "HTTP 200". The FizTrade draft (PR #15) has the same addition as its task 6.3; whichever is built first covers both.
- **Redaction (CORE-3.4).** The execute pipeline and the connect route call `secretsOf` after calling the provider instead of before, so a token the provider fetched during the call is also redacted.

## 7. Project layout

```
src/
  app/                    # Next.js routes (pages + api)
  components/             # SchemaForm, ResultView, ConfirmDialog, …
  core/                   # provider interface, buildRequest, redact, errors, registry checks
  server/                 # session, origin check, logger, execute pipeline
  providers/
    index.ts              # registry
    finix/                # see specs/providers/finix
tests/
  e2e/                    # Playwright
  smoke/                  # opt-in real-sandbox tests
```

## 8. Decisions to confirm

1. **Stack**: Next.js + TypeScript as above. Alternative: a separate React SPA plus an Express/Fastify API. That is more moving parts for no gain at this size.
2. **Credential storage**: an encrypted cookie only, so nothing persists. Saved credentials or "remember me" would need a database and encryption at rest, which v1 does not do.
3. **No app login**: anyone who can reach the app can use it with their own keys. If it will be public, consider basic auth or SSO in front of it.
