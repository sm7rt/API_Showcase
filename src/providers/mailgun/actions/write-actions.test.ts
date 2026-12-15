/** Request building for every Mailgun write action (MG-7.1), plus the rules across fields. */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { BuildRequestError, buildRequest } from "@/core/build-request";
import type { ActionInput } from "@/core/provider";
import { fieldsOf, type JsonSchema } from "@/lib/schema-form";
import { mailgunUrl } from "../client";
import { mailgunActions } from ".";

const writes = mailgunActions.filter((a) => a.kind !== "read");
function action(id: string) {
  const found = writes.find((a) => a.id === id);
  if (!found) throw new Error(`no write action ${id}`);
  return found;
}

const formSchema = (schema: z.ZodType) => z.toJSONSchema(schema, { io: "input" }) as JsonSchema;

/** Validates input with the action's schemas, as the execute route does, then builds. */
function build(id: string, input: ActionInput = {}) {
  const a = action(id);
  return buildRequest(a, {
    path: a.params.path?.parse(input.path ?? {}) as Record<string, unknown> | undefined,
    query: a.params.query?.parse(input.query ?? {}) as Record<string, unknown> | undefined,
    body: a.params.body?.parse(input.body ?? {}),
  });
}

const errors = (id: string, where: "query" | "body", value: unknown) => {
  const parsed = action(id).params[where]!.safeParse(value);
  return parsed.success ? [] : parsed.error.issues.map((i) => i.message);
};

const D = { domain_name: "a.com" };
const N = { name: "a.com" };
const L = { list_address: "dev@a.com" };
const M = { ...L, member_address: "jo@b.com" };
const T = { template_name: "hi" };
const V = { ...T, version_name: "v1" };
const IP = "192.0.2.1";
const S = { subaccount_id: "s1" };
const CSV = { name: "a.csv", type: "text/csv", size: 3, data: "YWJj" };
const ALERT = { name: "n", metric: "hard_bounce_rate", comparator: ">", limit: "0.05", dimension: "domain" };
const LIMIT = { ...ALERT, metric: "seed_test_count" };
const SETTING = { event_type: "ip_listed", channel: "email", settings: { emails: ["a@b.com"] } };
const METRIC = { metric: "seed_test_count", limit: "5", subaccount_id: "s1" };
const WARN = { alert_channels: ["email"], warning_perc_one: 60 };
const HOOK = { url: "https://x.com/h", event_types: ["opened", "clicked"] };
const SPILL = { extra_dedicated_ips: { pool_id: null } };

type Encoding = "json" | "multipart" | "form";
/** [action, path and query input, "METHOD url", encoding and body]. The body sent equals the body entered. */
const CASES: [id: string, input: ActionInput, request: string, encoding?: Encoding, body?: Record<string, unknown>][] = [
  ["messages.send_mime", { path: D }, "POST /v3/a.com/messages.mime", "multipart", { to: "jo@b.com", message: CSV }],
  ["messages.resend", { path: { ...D, storage_key: "K" } }, "POST /v3/domains/a.com/messages/K", "multipart", { to: "jo@b.com" }],
  // The storage host becomes the URL's host; see client.test.ts.
  ["messages.delete_queued", { path: D, query: { storage_host: "storage-us-east4.api.mailgun.net" } }, "DELETE /v3/a.com/envelopes"],
  ["domains.create", {}, "POST /v4/domains", "multipart", { name: "a.com", wildcard: true, dkim_key_size: "2048" }],
  ["domains.update", { path: N }, "PUT /v4/domains/a.com", "multipart", { spam_action: "tag" }],
  ["domains.verify", { path: N }, "PUT /v4/domains/a.com/verify"],
  ["domains.delete", { path: N }, "DELETE /v3/domains/a.com"],
  ["domains.tracking.click", { path: N }, "PUT /v3/domains/a.com/tracking/click", "multipart", { active: "htmlonly" }],
  ["domains.tracking.open", { path: N }, "PUT /v3/domains/a.com/tracking/open", "multipart", { active: false }],
  ["domains.tracking.unsubscribe", { path: N }, "PUT /v3/domains/a.com/tracking/unsubscribe", "multipart", { active: true, text_footer: "x" }],
  ["domains.tracking_certificate.create", { path: { domain: "e.a.com" } }, "POST /v2/x509/e.a.com"],
  ["domains.tracking_certificate.regenerate", { path: { domain: "e.a.com" } }, "PUT /v2/x509/e.a.com"],
  ["domain_webhooks.create", { path: { domain: "a.com" } }, "POST /v3/domains/a.com/webhooks", "multipart", { id: "opened", url: ["https://x.com/h"] }],
  ["domain_webhooks.update", { path: { ...D, webhook_name: "opened" } }, "PUT /v3/domains/a.com/webhooks/opened", "multipart", { url: ["https://x.com/h"] }],
  ["domain_webhooks.delete", { path: { ...D, webhook_name: "opened" } }, "DELETE /v3/domains/a.com/webhooks/opened"],
  ["domain_webhooks.create_for_events", { path: { domain: "a.com" } }, "POST /v4/domains/a.com/webhooks", "form", HOOK],
  ["domain_webhooks.update_events", { path: { domain: "a.com" } }, "PUT /v4/domains/a.com/webhooks", "form", HOOK],
  ["domain_webhooks.delete_urls", { path: { domain: "a.com" }, query: { url: ["https://x.com", "https://y.com"] } }, "DELETE /v4/domains/a.com/webhooks?url=https%3A%2F%2Fx.com&url=https%3A%2F%2Fy.com"],
  ["account_webhooks.create", {}, "POST /v1/webhooks", "multipart", HOOK],
  ["account_webhooks.update", { path: { webhook_id: "w1" } }, "PUT /v1/webhooks/w1", "multipart", HOOK],
  ["account_webhooks.delete", { path: { webhook_id: "w1" } }, "DELETE /v1/webhooks/w1"],
  ["account_webhooks.delete_many", { query: { webhook_ids: "w1,w2" } }, "DELETE /v1/webhooks?webhook_ids=w1%2Cw2"],
  ["dkim_keys.create", {}, "POST /v1/dkim/keys", "multipart", { signing_domain: "a.com", selector: "s1", bits: "2048" }],
  ["dkim_keys.delete", { query: { signing_domain: "a.com", selector: "s1" } }, "DELETE /v1/dkim/keys?signing_domain=a.com&selector=s1"],
  ["dkim_keys.activate", { path: { authority_name: "a.com", selector: "s1" } }, "PUT /v4/domains/a.com/keys/s1/activate"],
  ["dkim_keys.deactivate", { path: { authority_name: "a.com", selector: "s1" } }, "PUT /v4/domains/a.com/keys/s1/deactivate"],
  ["dkim_keys.set_authority", { path: N }, "PUT /v3/domains/a.com/dkim_authority", "multipart", { self: true }],
  ["dkim_keys.set_selector", { path: N }, "PUT /v3/domains/a.com/dkim_selector", "multipart", { dkim_selector: "s2" }],
  ["dkim_keys.set_rotation", { path: N }, "PUT /v1/dkim_management/domains/a.com/rotation", "multipart", { rotation_enabled: true, rotation_interval: "30d" }],
  ["dkim_keys.rotate", { path: N }, "POST /v1/dkim_management/domains/a.com/rotate"],
  ["bounces.add", { path: D }, "POST /v3/a.com/bounces", "multipart", { address: "jo@b.com", code: "550" }],
  ["bounces.import", { path: D }, "POST /v3/a.com/bounces/import", "multipart", { file: CSV }],
  ["bounces.delete", { path: { ...D, address: "jo@b.com" } }, "DELETE /v3/a.com/bounces/jo%40b.com"],
  ["bounces.clear", { path: D }, "DELETE /v3/a.com/bounces"],
  ["unsubscribes.add", { path: D }, "POST /v3/a.com/unsubscribes", "multipart", { address: "jo@b.com", tags: "*" }],
  ["unsubscribes.import", { path: D }, "POST /v3/a.com/unsubscribes/import", "multipart", { file: CSV }],
  ["unsubscribes.delete", { path: { ...D, address: "jo@b.com" } }, "DELETE /v3/a.com/unsubscribes/jo%40b.com"],
  ["unsubscribes.clear", { path: D }, "DELETE /v3/a.com/unsubscribes"],
  ["complaints.add", { path: D }, "POST /v3/a.com/complaints", "multipart", { address: "jo@b.com" }],
  ["complaints.import", { path: D }, "POST /v3/a.com/complaints/import", "multipart", { file: CSV }],
  ["complaints.delete", { path: { ...D, address: "jo@b.com" } }, "DELETE /v3/a.com/complaints/jo%40b.com"],
  ["complaints.clear", { path: D }, "DELETE /v3/a.com/complaints"],
  ["allowlist.add", { path: D }, "POST /v3/a.com/whitelists", "multipart", { domain: "b.com" }],
  ["allowlist.import", { path: D }, "POST /v3/a.com/whitelists/import", "multipart", { file: CSV }],
  ["allowlist.delete", { path: { ...D, value: "b.com" } }, "DELETE /v3/a.com/whitelists/b.com"],
  ["allowlist.clear", { path: D }, "DELETE /v3/a.com/whitelists"],
  ["routes.create", {}, "POST /v3/routes", "form", { expression: "catch_all()", action: ["stop()"], priority: 1 }],
  ["routes.update", { path: { id: "r1" } }, "PUT /v3/routes/r1", "form", { priority: 0 }],
  ["routes.delete", { path: { id: "r1" } }, "DELETE /v3/routes/r1"],
  ["forwards.create", {}, "POST /v3/forwards", "multipart", { match: "*@a.com", "forward.recipient": ["jo@b.com"] }],
  ["forwards.update", { path: { id: "f1" } }, "PUT /v3/forwards/f1", "multipart", { "forward.url": [""] }],
  ["forwards.delete", { path: { id: "f1" }, query: { "domain.name": "a.com" } }, "DELETE /v3/forwards/f1?domain.name=a.com"],
  ["lists.create", {}, "POST /v3/lists", "multipart", { address: "dev@a.com", access_level: "members" }],
  ["lists.update", { path: L }, "PUT /v3/lists/dev%40a.com", "multipart", { reply_preference: "sender" }],
  ["lists.delete", { path: L }, "DELETE /v3/lists/dev%40a.com"],
  ["lists.members.add", { path: L }, "POST /v3/lists/dev%40a.com/members", "multipart", { address: "jo@b.com", vars: { age: 27 }, upsert: true }],
  ["lists.members.add_many", { path: L }, "POST /v3/lists/dev%40a.com/members.json", "multipart", { members: '["jo@b.com"]' }],
  ["lists.members.import", { path: L }, "POST /v3/lists/dev%40a.com/members.csv", "multipart", { members: CSV }],
  ["lists.members.update", { path: M }, "PUT /v3/lists/dev%40a.com/members/jo%40b.com", "multipart", { subscribed: false }],
  ["lists.members.delete", { path: M }, "DELETE /v3/lists/dev%40a.com/members/jo%40b.com"],
  ["ips.request_new", {}, "POST /v3/ips/request/new"],
  ["ips.assign_all_domains", { path: { ip: IP } }, "POST /v3/ips/192.0.2.1/domains"],
  ["ips.remove_all_domains", { path: { ip: IP }, query: { alternative: "192.0.2.2" } }, "DELETE /v3/ips/192.0.2.1/domains?alternative=192.0.2.2"],
  ["ips.set_band", { path: { addr: IP } }, "POST /v3/ips/192.0.2.1/ip_band", "multipart", { ip_band: "b" }],
  ["ips.update_subaccounts", {}, "PATCH /v3/ips/subaccounts", "multipart", { subaccount_id: ["s1"], link_ip: [IP] }],
  ["ips.update_account_spillover", {}, "PATCH /v3/ips/account/settings", "json", SPILL],
  ["ips.update_domain_spillover", { path: N }, "PATCH /v3/ips/domain/a.com", "json", SPILL],
  ["ips.remove_from_domain", { path: { ...N, ip: "ip_pool" }, query: { ip: "shared" } }, "DELETE /v3/domains/a.com/ips/ip_pool?ip=shared"],
  ["ips.remove_from_domain_pool", { path: { ...N, ip: IP } }, "DELETE /v3/domains/a.com/pool/192.0.2.1"],
  ["ip_pools.create", {}, "POST /v3/ip_pools", "multipart", { name: "n", description: "d", ip: [IP] }],
  ["ip_pools.update", { path: { pool_id: "p1" } }, "PATCH /v3/ip_pools/p1", "multipart", { add_ip: [IP] }],
  ["ip_pools.delete", { path: { pool_id: "p1" }, query: { pool_id: "p2" } }, "DELETE /v3/ip_pools/p1?pool_id=p2"],
  ["ip_pools.add_ip", { path: { pool_id: "p1", ip: IP } }, "PUT /v3/ip_pools/p1/ips/192.0.2.1"],
  ["ip_pools.add_ips", { path: { pool_id: "p1" } }, "POST /v3/ip_pools/p1/ips.json", "json", { ips: [IP] }],
  ["ip_pools.remove_ip", { path: { pool_id: "p1", ip: IP } }, "DELETE /v3/ip_pools/p1/ips/192.0.2.1"],
  ["ip_pools.delegate", { path: { pool_id: "p1" } }, "PUT /v3/ip_pools/p1/delegate", "multipart", S],
  ["ip_pools.revoke", { path: { pool_id: "p1" } }, "DELETE /v3/ip_pools/p1/delegate", "multipart", S],
  ["dynamic_pools.enroll_domain", { path: N, query: { replacement_ip: "shared" } }, "POST /v3/domains/a.com/dynamic_pools?replacement_ip=shared"],
  ["dynamic_pools.remove_domain", { path: N, query: { replacement_ip: ["shared"] } }, "DELETE /v3/domains/a.com/dynamic_pools?replacement_ip=shared"],
  ["dynamic_pools.enroll_all", {}, "POST /v3/domains/all/dynamic_pools/enroll?include_subaccounts=false"],
  ["dynamic_pools.set_all", {}, "POST /v3/dynamic_pools/all", "multipart", { good_reputation: [IP], poor_reputation: ["192.0.2.2"], new_senders: ["192.0.2.3"] }],
  ["dynamic_pools.delete_all", {}, "DELETE /v3/dynamic_pools/all"],
  ["dynamic_pools.add_ip", { path: { pool_name: "dynamic_good", ip: IP } }, "POST /v3/dynamic_pools/dynamic_good/192.0.2.1"],
  ["dynamic_pools.update", { path: { pool_name: "dynamic_good" } }, "PATCH /v3/dynamic_pools/dynamic_good", "multipart", { remove_ip: [IP] }],
  ["dynamic_pools.override", { path: N }, "PUT /v1/dynamic_pools/domains/a.com/override", "multipart", { pool: "dynamic_good" }],
  ["dynamic_pools.remove_override", { path: N }, "DELETE /v1/dynamic_pools/domains/a.com/override"],
  ["ip_warmups.create", { path: { addr: IP } }, "POST /v3/ip_warmups/192.0.2.1"],
  ["ip_warmups.cancel", { path: { addr: IP } }, "DELETE /v3/ip_warmups/192.0.2.1"],
  ["tags.update", {}, "PUT /v1/analytics/tags", "json", { tag: "t", description: "d" }],
  ["tags.delete", {}, "DELETE /v1/analytics/tags", "json", { tag: "t" }],
  ["send_alerts.create", {}, "POST /v1/thresholds/alerts/send", "json", { ...ALERT, alert_channels: ["email"] }],
  ["send_alerts.update", { path: { name: "n" } }, "PUT /v1/thresholds/alerts/send/n", "json", ALERT],
  ["send_alerts.delete", { path: { name: "n" } }, "DELETE /v1/thresholds/alerts/send/n"],
  ["alerts.create", {}, "POST /v1/alerts/settings/events", "json", SETTING],
  ["alerts.update", { path: { id: "x" } }, "PUT /v1/alerts/settings/events/x", "json", SETTING],
  ["alerts.delete", { path: { id: "x" } }, "DELETE /v1/alerts/settings/events/x"],
  ["alerts.reset_signing_key", {}, "PUT /v1/alerts/settings/webhooks/signing_key"],
  ["alerts.test_webhook", {}, "POST /v1/alerts/webhooks/test", "json", { event_type: "e", url: "https://x.com" }],
  ["alerts.test_email", {}, "POST /v1/alerts/email/test", "json", { event_type: "e", emails: ["a@b.com"] }],
  ["alerts.test_slack", {}, "POST /v1/alerts/slack/test", "json", { event_type: "e" }],
  ["alerts.slack.update", {}, "PUT /v1/alerts/settings/slack", "json", { token: "xoxb-1" }],
  ["alerts.slack.delete", {}, "DELETE /v1/alerts/settings/slack"],
  ["alerts.slack.revoke", {}, "DELETE /v1/alerts/slack/oauth"],
  ["limits.create", {}, "POST /v1/thresholds/limits", "json", LIMIT],
  ["limits.update", { path: { name: "n" } }, "PUT /v1/thresholds/limits/n", "json", LIMIT],
  ["limits.delete", { path: { name: "n" } }, "DELETE /v1/thresholds/limits/n"],
  ["limits.metric.create", {}, "POST /v2/thresholds/limits", "json", METRIC],
  ["limits.metric.update", { path: { metric: "seed_test_count" } }, "PUT /v2/thresholds/limits/seed_test_count", "json", METRIC],
  ["limits.metric.delete", { path: { metric: "seed_test_count" } }, "DELETE /v2/thresholds/limits/seed_test_count"],
  ["limits.warnings.create", {}, "POST /v2/thresholds/limits-primary", "json", WARN],
  ["limits.warnings.update", {}, "PUT /v2/thresholds/limits-primary", "json", WARN],
  ["limits.warnings.delete", {}, "DELETE /v2/thresholds/limits-primary"],
  ["account.update", { query: { name: "Acme" } }, "PUT /v5/accounts?name=Acme"],
  ["account.update_features", {}, "PUT /v5/accounts/features", "form", { ai_insights: { enabled: false } }],
  ["account.reset_signing_key", {}, "POST /v5/accounts/http_signing_key"],
  ["account.resend_activation", {}, "POST /v5/accounts/resend_activation_email"],
  ["account.sandbox_recipients.add", { query: { email: "jo@b.com" } }, "POST /v5/sandbox/auth_recipients?email=jo%40b.com"],
  ["account.sandbox_recipients.delete", { path: { email: "jo@b.com" } }, "DELETE /v5/sandbox/auth_recipients/jo%40b.com"],
  ["account.sending_limit.set", { query: { limit: 500 } }, "PUT /v5/accounts/limit/custom/monthly?limit=500"],
  ["account.sending_limit.delete", {}, "DELETE /v5/accounts/limit/custom/monthly"],
  ["account.enable_sending", {}, "PUT /v5/accounts/limit/custom/enable"],
  ["account.ip_allowlist.add", {}, "POST /v2/ip_whitelist", "multipart", { address: IP }],
  ["account.ip_allowlist.update", {}, "PUT /v2/ip_whitelist", "multipart", { address: IP, description: "d" }],
  ["account.ip_allowlist.delete", { query: { address: IP } }, "DELETE /v2/ip_whitelist?address=192.0.2.1"],
  ["subaccounts.create", { query: { name: "EU" } }, "POST /v5/accounts/subaccounts?name=EU"],
  ["subaccounts.disable", { path: S, query: { reason: "r" } }, "POST /v5/accounts/subaccounts/s1/disable?reason=r"],
  ["subaccounts.enable", { path: S }, "POST /v5/accounts/subaccounts/s1/enable"],
  ["subaccounts.sending_limit.set", { path: S, query: { limit: 5 } }, "PUT /v5/accounts/subaccounts/s1/limit/custom/monthly?limit=5"],
  ["subaccounts.sending_limit.delete", { path: S }, "DELETE /v5/accounts/subaccounts/s1/limit/custom/monthly"],
  ["subaccounts.update_features", { path: S }, "PUT /v5/accounts/subaccounts/s1/features", "form", { sending: { enabled: false } }],
  ["keys.create", {}, "POST /v1/keys", "multipart", { role: "basic", expiration: 60 }],
  ["keys.delete", { path: { key_id: "k1" } }, "DELETE /v1/keys/k1"],
  ["keys.regenerate_public", {}, "POST /v1/keys/public"],
  ["credentials.create", { path: D }, "POST /v3/domains/a.com/credentials", "multipart", { login: "jo@a.com", password: "pw" }],
  ["credentials.update", { path: { ...D, spec: "jo" } }, "PUT /v3/domains/a.com/credentials/jo", "multipart", { password: "pw" }],
  ["credentials.delete", { path: { ...D, spec: "jo" } }, "DELETE /v3/domains/a.com/credentials/jo"],
  ["credentials.delete_all", { path: D }, "DELETE /v3/domains/a.com/credentials"],
];

/** Domain and account templates share their cases. */
for (const [id, base, at] of [
  ["templates", "/v3/a.com/templates", D],
  ["account_templates", "/v4/templates", {}],
] as const) {
  const copies = { requests: [{ account_id: "1", name: "hi2" }] };
  CASES.push(
    [`${id}.create`, { path: at }, `POST ${base}`, "multipart", { name: "hi", template: "<p>", headers: { Subject: "S" } }],
    [`${id}.update`, { path: { ...at, ...T } }, `PUT ${base}/hi`, "multipart", { description: "d" }],
    [`${id}.delete`, { path: { ...at, ...T } }, `DELETE ${base}/hi`],
    [`${id}.clear`, { path: at }, `DELETE ${base}`],
    [`${id}.copy`, { path: { ...at, ...T } }, `PUT ${base}/hi/copy`, "json", copies],
    [`${id}.rename`, { path: { ...at, ...T, new_template_name: "yo" } }, `PUT ${base}/hi/rename/yo`],
    [`${id}.versions.create`, { path: { ...at, ...T } }, `POST ${base}/hi/versions`, "multipart", { template: "<p>", tag: "v2", active: "yes" }],
    [`${id}.versions.update`, { path: { ...at, ...V } }, `PUT ${base}/hi/versions/v1`, "multipart", { active: "yes" }],
    [`${id}.versions.delete`, { path: { ...at, ...V } }, `DELETE ${base}/hi/versions/v1`],
    [`${id}.versions.copy`, { path: { ...at, ...V, new_version_name: "v2" }, query: { comment: "c" } }, `PUT ${base}/hi/versions/v1/copy/v2?comment=c`],
  );
}

describe("Mailgun write actions", () => {
  it.each(CASES)("MG-3.3 MG-3.7 %s builds its request", (id, input, expected, encoding, body) => {
    const request = build(id, { ...input, body });
    const url = mailgunUrl(request, { apiKey: "k", region: "us" });
    expect(`${request.method} ${url.pathname}${url.search}`).toBe(expected);
    expect(request.body).toEqual(body);
    expect(request.encoding).toBe(encoding === "json" ? undefined : encoding);
  });

  it("MG-7.1 the cases cover every write action", () => {
    expect([...CASES.map(([id]) => id), "messages.send"].sort()).toEqual(writes.map((a) => a.id).sort());
  });

  it("MG-3.4 everything that deletes or sends email is destructive", () => {
    const risky = writes.filter((a) => a.method === "DELETE" || a.id.startsWith("messages."));
    expect(risky.filter((a) => a.kind !== "destructive").map((a) => a.id)).toEqual([]);
    expect(writes.filter((a) => a.kind === "destructive")).toHaveLength(62);
  });

  it("CORE-5.3 a dot can't turn deleting one record into clearing the list", () => {
    expect(() => build("bounces.delete", { path: { ...D, address: "." } })).toThrow(BuildRequestError);
    expect(() => build("templates.delete", { path: { ...D, template_name: ".." } })).toThrow(BuildRequestError);
  });
});

describe("Mailgun messages.send", () => {
  const send = (body: unknown) => build("messages.send", { path: D, body });
  const MAIL = { from: "a@a.com", to: "jo@b.com", subject: "Hi", text: "Hello" };

  it("MG-3.3 merges the extra fields into the form; a named field wins", () => {
    const request = send({ ...MAIL, "o:tag": ["x", "y"], attachment: CSV, extra_fields: { "h:Reply-To": "r@a.com", to: "other@b.com" } });
    expect(request).toMatchObject({ method: "POST", path: "/v3/a.com/messages", encoding: "multipart" });
    expect(request.body).toEqual({ ...MAIL, "o:tag": ["x", "y"], attachment: CSV, "h:Reply-To": "r@a.com" });
  });

  it("MG-6.2 offers test mode, off by default", () => {
    expect(send(MAIL).body).not.toHaveProperty("o:testmode");
    expect(send({ ...MAIL, "o:testmode": "yes" }).body).toMatchObject({ "o:testmode": "yes" });
  });

  it("CORE-5.3 needs a sender, subject and content, unless a template brings them", () => {
    expect(errors("messages.send", "body", { to: "jo@b.com" })).toEqual([
      "From is required unless you use a template",
      "Subject is required unless you use a template",
      "Fill in text, html or template",
    ]);
    expect(errors("messages.send", "body", { to: "jo@b.com", template: "hi" })).toEqual([]);
    expect(errors("messages.send", "body", { ...MAIL, text: undefined, extra_fields: { "amp-html": "<html>" } })).toEqual([]);
  });
});

describe("Mailgun multi-line fields", () => {
  it("MG-3.8 marks exactly the content fields as multi-line", () => {
    const found = writes.flatMap((a) =>
      a.params.body ? fieldsOf(formSchema(a.params.body)).filter((f) => f.kind === "multiline").map((f) => `${a.id} ${f.name}`) : [],
    );
    const templates = ["templates", "account_templates"].flatMap((id) => [".create", ".versions.create", ".versions.update"].map((s) => `${id}${s} template`));
    expect(found.sort()).toEqual(
      ["messages.send text", "messages.send html", "domains.tracking.unsubscribe html_footer", "domains.tracking.unsubscribe text_footer", ...templates].sort(),
    );
  });

  it("MG-3.8 the server keeps the text as typed and refuses blank text", () => {
    const body = { template: "  <p>\n\tHi\n</p>\n" };
    expect(build("templates.versions.update", { path: { ...D, ...V }, body }).body).toEqual(body);
    expect(errors("templates.versions.update", "body", { template: " \n" })).toEqual(["Content is required"]);
  });
});

describe("Mailgun field labels", () => {
  it.each(["messages.send", "messages.send_mime"])("MG-3.8 %s gives every prefixed parameter a readable label, and keeps its help", (id) => {
    const fields = fieldsOf(formSchema(action(id).params.body!)).filter((f) => f.name.includes(":"));
    expect(Object.fromEntries(fields.map((f) => [f.name, f.label]))).toEqual({
      "t:variables": "Template variables",
      "o:tag": "Tags",
      "o:testmode": "Test mode",
      "o:deliverytime": "Delivery time",
      "o:tracking": "Tracking",
    });
    expect(fields.every((f) => f.description)).toBe(true);
    expect(fields.filter((f) => f.kind === "json").map((f) => f.name)).toEqual(["t:variables", "o:tag"]);
  });

  it("MG-3.8 no other write action has a prefixed parameter without a label", () => {
    const bare = writes.flatMap((a) => (a.params.body ? fieldsOf(formSchema(a.params.body)) : [])).filter((f) => f.label.includes(":"));
    expect(bare).toEqual([]);
  });
});

describe("Mailgun rules across fields", () => {
  it.each<[string, "query" | "body", unknown, string]>([
    ["domains.update", "body", {}, "Change at least one field"],
    ["account.update", "query", {}, "Change at least one field"],
    ["account_webhooks.delete_many", "query", {}, "Fill in webhook_ids or all"],
    ["allowlist.add", "body", {}, "Fill in either address or domain"],
    ["allowlist.add", "body", { address: "a@b.com", domain: "b.com" }, "Fill in either address or domain"],
    ["forwards.create", "body", { match: "*" }, "Fill in at least one destination"],
    ["ips.remove_from_domain", "query", { ip: "shared", pool_id: "p" }, "Fill in either ip or pool_id, not both"],
    ["ips.update_subaccounts", "body", { link_ip: [IP] }, "Fill in either subaccount_id or all_subaccounts"],
    ["ips.update_subaccounts", "body", { subaccount_id: ["s1"] }, "Fill in link_ip or unlink_ip"],
    ["dynamic_pools.remove_domain", "query", {}, "Fill in either replacement_ip or replacement_pool_id"],
    ["keys.create", "body", { role: "sending", kind: "domain" }, "Domain keys need a domain"],
    ["lists.members.add_many", "body", { members: "jo@b.com" }, 'Enter a JSON list, e.g. ["jo@example.com"]'],
  ])("CORE-5.3 %s refuses an incomplete or conflicting %s: %j", (id, where, value, message) => {
    expect(errors(id, where, value)).toEqual([message]);
  });

  it("MG-6.1 masks every password and token field", () => {
    const secret = /password|token$/;
    for (const a of writes) {
      const fields = Object.keys((a.params.body as { shape?: object } | undefined)?.shape ?? {}).filter((f) => secret.test(f));
      expect(a.sensitive ?? [], a.id).toEqual(fields);
    }
    expect(writes.filter((a) => a.sensitive).map((a) => a.id).sort()).toEqual([
      "alerts.slack.update",
      "credentials.create",
      "credentials.update",
      "domains.create",
      "domains.update",
    ]);
  });
});
