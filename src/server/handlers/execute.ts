/**
 * POST /api/providers/:id/actions/:actionId/execute (CORE-5, CORE-6).
 * Pipeline from specs/core/design.md §5 and task 2.6:
 * origin → session/provider → action → availability → validation → buildRequest
 * → cursor → send (60 s) → list items and cursor → redact → log → ActionResult.
 */
import { z } from "zod";
import { BuildRequestError, buildRequest } from "@/core/build-request";
import { ACTION_TIMEOUT_MS, errorFromThrown, withTimeout, withUnclearOutcome } from "@/core/errors";
import type { ActionDef, ActionInput, ProviderRequest, RawResponse } from "@/core/provider";
import { MAX_FILE_BYTES, withoutFileData } from "@/core/files";
import { maskPaths, redact } from "@/core/redact";
import { getAtPath, type ActionResult } from "@/core/result";
import { authenticate } from "../auth";
import type { ServerDeps } from "../deps";
import { apiError, badOrigin, json, readJson } from "../http";
import { passesOriginCheck } from "../origin";
import { fieldErrors } from "../validation";

const executeBody = z.object({
  params: z
    .object({
      path: z.record(z.string(), z.unknown()).optional(),
      query: z.record(z.string(), z.unknown()).optional(),
      body: z.unknown().optional(),
    })
    .default({}),
  cursor: z.object({ after: z.string().optional(), before: z.string().optional() }).optional(),
});

export async function executeAction(
  request: Request,
  deps: ServerDeps,
  providerId: string,
  actionId: string,
): Promise<Response> {
  if (!passesOriginCheck(request)) return badOrigin();

  const auth = await authenticate(request, deps, providerId);
  if (!auth.ok) return auth.response;
  const { provider, session, cookie } = auth;

  const action = provider.actions.find((a) => a.id === actionId);
  if (!action) return apiError(404, "not_found", `Unknown action "${actionId}".`, { cookie });

  const availability = action.availableTo?.(session.info) ?? { ok: true };
  if (!availability.ok) return apiError(403, "action_unavailable", availability.reason, { cookie });

  const body = executeBody.safeParse(await readJson(request));
  if (!body.success) {
    return apiError(400, "bad_request", "Expected { params, cursor? }.", { fields: fieldErrors(body.error, ""), cookie });
  }

  const validated = validateInput(action, body.data.params);
  if (!validated.ok) {
    return apiError(422, "invalid_input", "Some inputs are missing or invalid.", { fields: validated.fields, cookie });
  }

  let providerRequest: ProviderRequest;
  try {
    providerRequest = buildRequest(action, validated.input);
  } catch (error) {
    if (error instanceof BuildRequestError) return apiError(422, "invalid_input", error.message, { cookie });
    throw error;
  }
  const cursor = body.data.cursor;
  if (cursor && action.result?.pagination && provider.applyCursor) {
    providerRequest = provider.applyCursor(providerRequest, cursor);
  }

  const started = deps.now();
  let result: ActionResult;
  try {
    const res = await withTimeout(
      (signal) => provider.send(providerRequest, session.creds, signal),
      ACTION_TIMEOUT_MS,
      request.signal,
    );
    const ok = res.status >= 200 && res.status < 300 && !provider.isFailure?.(res); // CORE-6.9
    result = toResult(action, providerRequest, res, ok, deps.now() - started, (r) =>
      provider.normalizeError(r, session.info),
    );
    if (result.ok && action.result?.pagination && provider.nextCursor) {
      const next = provider.nextCursor(res, providerRequest);
      if (next.next || next.prev) result.cursor = stripUndefined(next);
    }
  } catch (error) {
    const normalized = errorFromThrown(error);
    if (normalized.category === "unknown") {
      deps.logger.warn("action.error", { provider: provider.id, action: action.id, error: (error as Error)?.name });
    }
    result = { ok: false, status: 0, durationMs: deps.now() - started, request: providerRequest, error: normalized };
  }

  if (result.error && action.kind !== "read") result.error = withUnclearOutcome(result.error); // CORE-5.15

  // CORE-3.7: card and account numbers don't go back to the browser or into history.
  if (result.request.body !== undefined) {
    // CORE-5.9: file bytes stay out of the result; name, type and size remain.
    const body = withoutFileData(result.request.body);
    result.request = { ...result.request, body: maskPaths(body, sensitivePaths(action)) };
  }
  // Read after the call: a provider may have fetched a token while sending (CORE-3.4).
  const safe = redact(result, provider.secretsOf(session.creds));
  deps.logger.info("action.run", {
    provider: provider.id,
    action: action.id,
    ok: safe.ok,
    status: safe.status,
    durationMs: safe.durationMs,
    requestId: safe.requestId,
  });
  return json(safe, { cookie });
}

type Validated = { ok: true; input: ActionInput } | { ok: false; fields: Record<string, string[]> };

/** Validates each part against its schema, applying defaults (CORE-5.3). */
function validateInput(action: ActionDef, raw: ActionInput): Validated {
  const input: ActionInput = {};
  const fields: Record<string, string[]> = {};
  for (const where of ["path", "query"] as const) {
    const schema = action.params[where];
    if (!schema) continue;
    const parsed = schema.safeParse(raw[where] ?? {});
    if (parsed.success) input[where] = parsed.data as Record<string, unknown>;
    else Object.assign(fields, fieldErrors(parsed.error, where));
  }
  if (action.params.body) {
    const parsed = action.params.body.safeParse(raw.body);
    if (parsed.success) input.body = parsed.data;
    else Object.assign(fields, fieldErrors(parsed.error, "body"));
  }
  return Object.keys(fields).length > 0 ? { ok: false, fields } : { ok: true, input };
}

/** Sensitive paths are named as in the form; a GraphQL body holds those fields under "variables". */
function sensitivePaths(action: ActionDef): string[] | undefined {
  return action.graphql ? action.sensitive?.map((path) => `variables.${path}`) : action.sensitive;
}

function toResult(
  action: ActionDef,
  request: ProviderRequest,
  res: RawResponse,
  ok: boolean,
  durationMs: number,
  normalizeError: (res: RawResponse) => ActionResult["error"],
): ActionResult {
  const result: ActionResult = { ok, status: res.status, durationMs, request };
  if (res.requestId) result.requestId = res.requestId;
  if (!ok) {
    result.error = normalizeError(res);
    return result;
  }
  if (action.download && res.file) {
    if (res.file.size > MAX_FILE_BYTES) {
      return {
        ...result,
        ok: false,
        error: { category: "upstream", messages: ["The file is larger than 10 MB, which this app can't pass on."] },
      };
    }
    result.file = res.file;
    return result;
  }
  result.data = res.body;
  if (action.result?.listPath) {
    const items = getAtPath(res.body, action.result.listPath);
    // An empty page is often returned without the list key at all.
    result.items = Array.isArray(items) ? items : [];
  }
  return result;
}

function stripUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}
