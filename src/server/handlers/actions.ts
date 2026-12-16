/** GET /api/providers/:id/actions (CORE-4.1, 4.2, 4.4). */
import { z } from "zod";
import type { ActionDef, ActionKind, ActionResultHints, Availability, HttpMethod, SessionInfo } from "@/core/provider";
import { authenticate } from "../auth";
import type { ServerDeps } from "../deps";
import { json } from "../http";

export type JsonSchema = Record<string, unknown>;

/** An action as the browser sees it: data only, schemas as JSON Schema. */
export interface ActionSummary {
  id: string;
  name: string;
  description: string;
  category: string;
  kind: ActionKind;
  method: HttpMethod;
  path: string;
  params: { path?: JsonSchema; query?: JsonSchema; body?: JsonSchema };
  /** Shown in the request preview; never editable. */
  fixedBody?: Record<string, unknown>;
  extraBodyField?: string;
  bodyEncoding?: ActionDef["bodyEncoding"];
  graphql?: string;
  result?: ActionResultHints;
  availability: Availability;
}

export function summarizeAction(action: ActionDef, session: SessionInfo): ActionSummary {
  const params: ActionSummary["params"] = {};
  for (const where of ["path", "query", "body"] as const) {
    const schema = action.params[where];
    // "input" so fields with defaults are optional in the form (CORE-5.1).
    if (schema) params[where] = z.toJSONSchema(schema, { io: "input" }) as JsonSchema;
  }
  return {
    id: action.id,
    name: action.name,
    description: action.description,
    category: action.category,
    kind: action.kind,
    method: action.method,
    path: action.path,
    params,
    ...(action.fixedBody ? { fixedBody: action.fixedBody } : {}),
    ...(action.extraBodyField ? { extraBodyField: action.extraBodyField } : {}),
    ...(action.bodyEncoding ? { bodyEncoding: action.bodyEncoding } : {}),
    ...(action.graphql ? { graphql: action.graphql } : {}),
    ...(action.result ? { result: action.result } : {}),
    availability: action.availableTo ? action.availableTo(session) : { ok: true },
  };
}

export async function listActions(request: Request, deps: ServerDeps, providerId: string): Promise<Response> {
  const auth = await authenticate(request, deps, providerId);
  if (!auth.ok) return auth.response;
  const actions = auth.provider.actions.map((a) => summarizeAction(a, auth.session.info));
  return json({ actions }, { cookie: auth.cookie });
}
