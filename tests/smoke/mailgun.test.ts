/**
 * MG-7.2: opt-in, read-only smoke test against a real Mailgun account.
 *
 *   MAILGUN_API_KEY=... [MAILGUN_REGION=eu] [MAILGUN_DOMAIN=mg.example.com] npm run test:smoke
 *
 * Runs the list actions that need no input, plus the per-domain lists when
 * MAILGUN_DOMAIN is set. A 401, 403 or 404 counts as a pass, because the plan
 * or the key's role may leave an endpoint out, but never for domains.list.
 */
import { describe, expect, it } from "vitest";
import { buildRequest } from "@/core/build-request";
import type { ActionDef, ActionInput } from "@/core/provider";
import { getAtPath } from "@/core/result";
import { mailgun } from "@/providers/mailgun";
import { mailgunCredentialsSchema, type MailgunCredentials } from "@/providers/mailgun/credentials";

const apiKey = process.env.MAILGUN_API_KEY;
const domain = process.env.MAILGUN_DOMAIN;
const creds = (): MailgunCredentials =>
  mailgunCredentialsSchema.parse({ apiKey, region: process.env.MAILGUN_REGION || "us" });
const signal = () => AbortSignal.timeout(30_000);

const METRICS: Record<string, unknown> = {
  "metrics.query": { duration: "7d", metrics: ["delivered_count"], dimensions: ["time"] },
  "metrics.usage": { duration: "7d", metrics: ["processed_count"], dimensions: ["time"] },
  "bounce_classification.query": { duration: "168h", metrics: ["classified_failures_count"], dimensions: ["entity-name"] },
};

/** The input to run an action with, or undefined when it needs an ID we don't have. */
function inputFor(action: ActionDef): ActionInput | undefined {
  const input: ActionInput = { body: { pagination: { limit: 1 }, ...(METRICS[action.id] as object) } };
  const names = Object.keys(action.params.path?.shape ?? {});
  if (names.length > 1 || (names.length === 1 && !["domain_name", "domain", "authority_name"].includes(names[0]))) return undefined;
  if (names.length === 1) {
    if (!domain) return undefined;
    input.path = { [names[0]]: domain };
  }
  return input;
}

const runnable = mailgun.actions.flatMap((action) => {
  const input = action.result?.listPath ? inputFor(action) : undefined;
  return input ? [[action.id, action, input] as const] : [];
});

describe.skipIf(!apiKey)("Mailgun smoke test", () => {
  it("only runs read actions", () => {
    expect(runnable.every(([, a]) => a.kind === "read")).toBe(true);
  });

  it("MG-2.1 verifies the key", async () => {
    const result = await mailgun.verify(creds(), signal());
    expect(result.ok, JSON.stringify(result.error?.messages)).toBe(true);
  });

  it.each(runnable)("MG-7.2 %s responds", async (id, action, input) => {
    const request = buildRequest(action, {
      path: input.path,
      query: action.params.query?.parse({}) as Record<string, unknown> | undefined,
      body: action.params.body?.parse(input.body),
    });
    const res = await mailgun.send(request, creds(), signal());
    const allowed = id === "domains.list" ? [200] : [200, 401, 403, 404];
    expect(allowed, `${id} returned ${res.status}: ${JSON.stringify(res.body)?.slice(0, 300)}`).toContain(res.status);
    if (res.status !== 200) return;
    const list = getAtPath(res.body, action.result!.listPath!);
    expect(list === null || list === undefined || Array.isArray(list), `${id} list path`).toBe(true);
  });
});
