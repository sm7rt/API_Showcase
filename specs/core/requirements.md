# Core: Requirements

Status: Approved

## Purpose

A web app where a user picks a platform (Finix first; Shopify, PayPal and others later), enters API credentials for it, sees every action those credentials can perform, runs one, and sees the result.

## Users

- **Operator**: a developer or ops person with API keys for a platform who wants to explore or run API operations without writing code.

There are no app accounts in v1. Anyone who can open the app can use it with their own keys.

## Glossary

- **Provider**: one supported platform (e.g. Finix). Implemented as a plugin.
- **Credentials**: the secret values a provider needs (for Finix: username, password, environment).
- **Session**: the period during which the app holds a user's credentials for one provider.
- **Action**: one operation the user can run against a provider (e.g. "List transfers", "Refund a transfer").
- **Action kind**: `read` (no side effects), `write` (changes data, reversible or harmless), `destructive` (moves money, cancels, or cannot be undone).

---

## CORE-1 Choose a platform

**Story:** As an operator, I want to choose which platform to connect to, so that I see the actions for that platform.

1. THE SYSTEM SHALL list every registered provider with its name, logo and a one-line description.
2. WHEN the user selects a provider THE SYSTEM SHALL take them to that provider's credential form.
3. THE SYSTEM SHALL build the list from the provider registry only. Adding a provider shall not need UI changes (see CORE-7).
4. WHERE a provider is registered but marked unavailable THE SYSTEM SHALL show it as "Coming soon" and not let the user select it.

## CORE-2 Enter credentials

**Story:** As an operator, I want to enter my API credentials, so that the app can act on my account.

1. THE SYSTEM SHALL render the credential form from the provider's declared credential fields (label, type, help text, required, secret).
2. THE SYSTEM SHALL mask fields declared secret, with a control to reveal them.
3. WHEN the user submits THE SYSTEM SHALL validate the fields locally, then ask the provider to verify the credentials with a live, read-only API call.
4. WHEN verification succeeds THE SYSTEM SHALL start a session and show the action catalog.
5. WHEN verification fails THE SYSTEM SHALL keep the user on the form, keep the non-secret values, clear the secret values, and show the reason: invalid credentials, insufficient permissions, wrong environment, provider unreachable, or unexpected error.
6. THE SYSTEM SHALL show while connected: the provider, the environment (e.g. Sandbox or Live), and a non-secret identifier for the credentials (e.g. a masked username).
7. WHEN the user chooses "Disconnect" THE SYSTEM SHALL end the session at once and return to the platform list.

## CORE-3 Protect credentials

**Story:** As an operator, I want my keys handled safely, so that using the app does not leak them.

1. THE SYSTEM SHALL NOT write credentials to a database, file, log, analytics event, error report or URL.
2. AFTER the user submits the credential form THE SYSTEM SHALL NOT expose credentials to browser JavaScript again. Credentials are held server-side or in an encrypted, HttpOnly cookie.
3. THE SYSTEM SHALL end a session after 30 minutes without activity, and when the browser session ends.
4. THE SYSTEM SHALL redact credential values from any provider error or response before showing or logging it.
5. THE SYSTEM SHALL send credentials to the provider only over HTTPS.
6. THE SYSTEM SHALL reject state-changing app requests that do not come from the app's own origin.
7. WHEN an action declares body fields as sensitive (e.g. card numbers) THE SYSTEM SHALL mask them to their last 4 characters in the request returned with a result and kept in history, and SHALL NOT log them.

## CORE-4 Browse actions

**Story:** As an operator, I want to see all the actions I can take, so that I can find the one I need.

1. WHILE connected THE SYSTEM SHALL list every action the provider declares, grouped by category (e.g. Transfers, Merchants).
2. THE SYSTEM SHALL show for each action: name, one-line description, kind (read / write / destructive) as a visible badge, and the HTTP method and path it calls.
3. THE SYSTEM SHALL let the user filter actions by text (name, description, category) and by kind.
4. WHERE the provider says an action is not available to the connected credentials (e.g. the wrong role) THE SYSTEM SHALL show it as unavailable with the reason, rather than hide it.

## CORE-5 Run an action

**Story:** As an operator, I want to fill in an action's inputs and run it, so that I can do the operation without writing code.

1. WHEN the user opens an action THE SYSTEM SHALL render an input form from the action's parameter schema: path, query and body parameters, with types, required markers, defaults, allowed values and help text.
2. THE SYSTEM SHALL support these field types: text, number, integer, boolean, single choice, date-time, key–value pairs (e.g. tags), and a raw JSON editor for complex bodies.
3. THE SYSTEM SHALL validate inputs in the browser before sending, and again on the server before calling the provider.
4. THE SYSTEM SHALL show a preview of the request that will be sent: method, path with parameters filled in, query string and body. The preview never shows credentials.
5. WHEN the action kind is `write` or `destructive` THE SYSTEM SHALL ask for confirmation before running it.
6. WHEN the action kind is `destructive` and the environment is a live (production) environment THE SYSTEM SHALL require the user to type a confirmation word before running it.
7. WHILE an action is running THE SYSTEM SHALL show progress and stop the user from submitting it twice.
8. THE SYSTEM SHALL give up on a provider call after 60 seconds and report a timeout.
9. THE SYSTEM SHALL support a file field: the user picks a file (at most 10 MB), and the action sends it as `multipart/form-data`.
11. WHERE an API expects `application/x-www-form-urlencoded` THE SYSTEM SHALL let an action send its body that way.
12. WHERE an action marks a text field as multi-line THE SYSTEM SHALL show a multi-line text box, and SHALL send the text as typed, including line breaks, indentation and spaces at either end. A box holding only blank space counts as empty.
13. WHERE an action gives a field a display name THE SYSTEM SHALL use it as the field's label. Otherwise the label is made from the parameter's name, as now.
14. WHERE a provider's API is GraphQL THE SYSTEM SHALL let an action declare a GraphQL document, SHALL send the form's values as its variables, and SHALL show the document as readable text in the request preview.
15. WHEN a `write` or `destructive` action ends in a timeout, a network error, a provider server error or an unexpected error THE SYSTEM SHALL tell the user that the change may have been made anyway, and to check before running it again.

## CORE-6 See results

**Story:** As an operator, I want to see what happened, so that I know whether the action worked and what it returned.

1. WHEN an action finishes THE SYSTEM SHALL show: success or failure, HTTP status, duration, and the provider's request ID if there is one.
2. WHEN the action succeeds THE SYSTEM SHALL show the response as a collapsible JSON tree, with a "Copy JSON" control.
3. WHEN the action returns a list THE SYSTEM SHALL also offer a table view of the items, with columns the action suggests.
4. WHEN a list result has more pages THE SYSTEM SHALL offer "Next page" (and "Previous page" where the provider supports it), which re-runs the action with the same inputs and the provider's cursor.
5. WHEN the action fails THE SYSTEM SHALL show the provider's error messages in plain language, plus the raw error body.
6. WHEN a result contains the ID of another resource the provider can fetch (e.g. a merchant ID in a transfer) THE SYSTEM SHOULD link it to the matching "Get" action with the ID filled in.
7. THE SYSTEM SHALL keep the results of the current session's last 20 runs in a history panel in browser memory only, and clear it on disconnect.
8. WHEN a response is a file rather than JSON THE SYSTEM SHALL show its type and size and offer to save it (files up to 10 MB).
9. WHERE a provider reports failures with a 2xx HTTP status THE SYSTEM SHALL let the provider mark such a response as failed, and SHALL show it as a failure with its real HTTP status.
10. WHERE an API serves a read-only query over POST THE SYSTEM SHALL offer the same table view and paging as for a GET list.

## CORE-7 Add providers without changing the core

**Story:** As a developer, I want to add a new platform by writing one module, so that the app grows without rewrites.

1. THE SYSTEM SHALL define one provider interface that covers: metadata, credential fields, environments, credential verification, the action catalog, and action execution.
2. A provider SHALL declare its actions as data: id, name, description, category, kind, HTTP method, path template, parameter schema, and result hints (list path, table columns, pagination style).
3. Adding a provider SHALL need only: a new provider module, one line in the registry, and its spec. No changes to pages, components or API routes.
4. THE SYSTEM SHALL check at build/test time that every registered action has a unique id, a valid schema, and a path template whose placeholders match its path parameters.

---

## Non-functional requirements

- **NFR-1 Type safety:** TypeScript in strict mode. Parameter schemas are the single source of truth for both form rendering and validation.
- **NFR-2 Tests:** every requirement has at least one automated test that names its ID. Provider HTTP calls are tested against mocked responses. A separate, opt-in smoke test runs against a real sandbox.
- **NFR-3 Accessibility:** keyboard-only use works end to end; form fields have labels; badges do not rely on colour alone.
- **NFR-4 Performance:** the action catalog renders in under 1 second for 200 actions; the app adds less than 200 ms to a provider call.
- **NFR-5 Observability:** the server logs each action run as provider, action id, status, duration and request ID. It never logs parameters, bodies or credentials.
- **NFR-6 Deployment:** runs with `npm run dev` locally and deploys as a single Node app. Its only required secret is `SESSION_SECRET`.

## Out of scope for v1

- App user accounts, teams, saved credentials, audit logs.
- Several providers connected at once.
- Webhook receiving.
- File uploads (e.g. dispute evidence).
- Running actions in bulk or on a schedule.
