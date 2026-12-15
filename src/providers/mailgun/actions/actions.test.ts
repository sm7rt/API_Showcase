/** Request building for every Mailgun action (MG-7.1), plus catalog-wide rules. */
import { describe, expect, it } from "vitest";
import { buildRequest } from "@/core/build-request";
import type { ActionInput } from "@/core/provider";
import { mailgunUrl } from "../client";
import { mailgunActions } from ".";

/** Validates input with the action's schemas, as the execute route does, then builds. */
function build(id: string, input: ActionInput = {}) {
  const a = mailgunActions.find((x) => x.id === id);
  if (!a) throw new Error(`no action ${id}`);
  return buildRequest(a, {
    path: a.params.path?.parse(input.path ?? {}) as Record<string, unknown> | undefined,
    query: a.params.query?.parse(input.query ?? {}) as Record<string, unknown> | undefined,
    body: a.params.body?.parse(input.body),
  });
}

const D = "mg.a.com";
const L = { list_address: "dev@a.com" };
const T = { template_name: "hi" };

/** [action, input, the URL Mailgun gets] */
const GETS: [string, ActionInput, string][] = [
  ["domains.list", { query: { state: "active", include_subaccounts: true } }, "/v4/domains?limit=20&state=active&include_subaccounts=true"],
  ["domains.get", { path: { name: D } }, "/v4/domains/mg.a.com"],
  ["domains.sending_queues", { path: { name: D } }, "/v3/domains/mg.a.com/sending_queues"],
  ["domains.tracking", { path: { name: D } }, "/v3/domains/mg.a.com/tracking"],
  ["domains.tracking_certificate", { path: { domain: "email.a.com" } }, "/v2/x509/email.a.com/status"],
  ["domain_webhooks.list", { path: { domain: D } }, "/v3/domains/mg.a.com/webhooks"],
  ["domain_webhooks.get", { path: { domain_name: D, webhook_name: "opened" } }, "/v3/domains/mg.a.com/webhooks/opened"],
  ["account_webhooks.list", { query: { webhook_ids: "1,2" } }, "/v1/webhooks?webhook_ids=1%2C2"],
  ["account_webhooks.get", { path: { webhook_id: "w1" } }, "/v1/webhooks/w1"],
  ["dkim_keys.list", { query: { selector: "s1" } }, "/v1/dkim/keys?limit=20&selector=s1"],
  ["dkim_keys.list_for_domain", { path: { authority_name: D } }, "/v4/domains/mg.a.com/keys"],
  ["messages.get", { path: { domain_name: D, storage_key: "BAAB=" } }, "/v3/domains/mg.a.com/messages/BAAB%3D"],
  ["events.list", { path: { domain_name: D }, query: { event: "failed", "message-id": "m@a" } }, "/v3/mg.a.com/events?limit=20&event=failed&message-id=m%40a"],
  ["tags.limits", {}, "/v1/analytics/tags/limits"],
  ["bounces.list", { path: { domain_name: D }, query: { term: "jo" } }, "/v3/mg.a.com/bounces?limit=20&term=jo"],
  ["bounces.get", { path: { domain_name: D, address: "jo@b.com" } }, "/v3/mg.a.com/bounces/jo%40b.com"],
  ["unsubscribes.list", { path: { domain_name: D } }, "/v3/mg.a.com/unsubscribes?limit=20"],
  ["unsubscribes.get", { path: { domain_name: D, address: "jo@b.com" } }, "/v3/mg.a.com/unsubscribes/jo%40b.com"],
  ["complaints.list", { path: { domain_name: D } }, "/v3/mg.a.com/complaints?limit=20"],
  ["complaints.get", { path: { domain_name: D, address: "jo@b.com" } }, "/v3/mg.a.com/complaints/jo%40b.com"],
  ["allowlist.list", { path: { domain_name: D } }, "/v3/mg.a.com/whitelists?limit=20"],
  ["allowlist.get", { path: { domain_name: D, value: "b.com" } }, "/v3/mg.a.com/whitelists/b.com"],
  ["routes.list", {}, "/v3/routes?limit=20"],
  ["routes.get", { path: { id: "r1" } }, "/v3/routes/r1"],
  ["routes.match", { query: { address: "jo@b.com" } }, "/v3/routes/match?address=jo%40b.com"],
  ["forwards.list", { query: { "domain.name": D } }, "/v3/forwards?limit=20&domain.name=mg.a.com"],
  ["forwards.get", { path: { id: "f1" } }, "/v3/forwards/f1"],
  ["lists.list", {}, "/v3/lists?limit=20"],
  ["lists.pages", {}, "/v3/lists/pages?limit=20"],
  ["lists.get", { path: L }, "/v3/lists/dev%40a.com"],
  ["lists.members.list", { path: L, query: { subscribed: false } }, "/v3/lists/dev%40a.com/members?limit=20&subscribed=false"],
  ["lists.members.pages", { path: L }, "/v3/lists/dev%40a.com/members/pages?limit=20"],
  ["lists.members.get", { path: { ...L, member_address: "jo@b.com" } }, "/v3/lists/dev%40a.com/members/jo%40b.com"],
  ["templates.list", { path: { domain_name: D } }, "/v3/mg.a.com/templates?limit=20"],
  ["templates.get", { path: { domain_name: D, ...T }, query: { active: "yes" } }, "/v3/mg.a.com/templates/hi?active=yes"],
  ["templates.versions.list", { path: { domain_name: D, ...T } }, "/v3/mg.a.com/templates/hi/versions?limit=20"],
  ["templates.versions.get", { path: { domain_name: D, ...T, version_name: "v1" } }, "/v3/mg.a.com/templates/hi/versions/v1"],
  ["account_templates.list", {}, "/v4/templates?limit=20"],
  ["account_templates.get", { path: T }, "/v4/templates/hi"],
  ["account_templates.versions.list", { path: T }, "/v4/templates/hi/versions?limit=20"],
  ["account_templates.versions.get", { path: { ...T, version_name: "v1" } }, "/v4/templates/hi/versions/v1"],
  ["ips.list", { query: { dedicated: true } }, "/v3/ips?dedicated=true"],
  ["ips.details", { query: { pool_id: "any" } }, "/v3/ips/details/all?limit=20&pool_id=any"],
  ["ips.get", { path: { ip: "192.0.2.1" } }, "/v3/ips/192.0.2.1"],
  ["ips.domains", { path: { ip: "192.0.2.1" } }, "/v3/ips/192.0.2.1/domains?limit=20"],
  ["ips.available", {}, "/v3/ips/request/new"],
  ["ips.account_spillover", {}, "/v3/ips/account/settings"],
  ["ips.domain_spillover", { path: { name: D } }, "/v3/ips/domain/mg.a.com"],
  ["ip_pools.list", {}, "/v3/ip_pools"],
  ["ip_pools.get", { path: { pool_id: "p1" } }, "/v3/ip_pools/p1"],
  ["ip_pools.domains", { path: { pool_id: "p1" }, query: { sort_by: "name" } }, "/v3/ip_pools/p1/domains?limit=20&sort_by=name"],
  ["ip_pools.delegated", {}, "/v5/accounts/subaccounts/ip_pools/all"],
  ["dynamic_pools.list", {}, "/v3/dynamic_pools"],
  ["dynamic_pools.domains", { query: { pool: "dynamic_good" } }, "/v1/dynamic_pools/domains?limit=20&pool=dynamic_good"],
  ["dynamic_pools.assignable_domains", {}, "/v3/domains/dynamic_pools/assignable"],
  ["dynamic_pools.preview", { path: { name: D } }, "/v1/dynamic_pools/domains/mg.a.com/preview"],
  ["dynamic_pools.domain_history", { path: { name: D } }, "/v1/dynamic_pools/domains/mg.a.com/history"],
  ["dynamic_pools.history", { query: { moved_to: "dynamic_poor" } }, "/v1/dynamic_pools/history?Limit=20&moved_to=dynamic_poor"],
  ["ip_warmups.list", {}, "/v3/ip_warmups?limit=20"],
  ["ip_warmups.get", { path: { addr: "192.0.2.1" } }, "/v3/ip_warmups/192.0.2.1"],
  ["send_alerts.list", {}, "/v1/thresholds/alerts/send"],
  ["send_alerts.get", { path: { name: "a b" } }, "/v1/thresholds/alerts/send/a%20b"],
  ["alerts.hits", {}, "/v1/thresholds/hits"],
  ["alerts.event_types", {}, "/v1/alerts/events"],
  ["alerts.settings", {}, "/v1/alerts/settings"],
  ["alerts.slack_channels.list", {}, "/v1/alerts/slack/channels?limit=20"],
  ["alerts.slack_channels.get", { path: { id: "C1" } }, "/v1/alerts/slack/channels/C1"],
  ["limits.list", {}, "/v1/thresholds/limits"],
  ["limits.get", { path: { name: "l1" } }, "/v1/thresholds/limits/l1"],
  ["limits.list_by_metric", {}, "/v2/thresholds/limits"],
  ["limits.warnings", {}, "/v2/thresholds/limits-primary"],
  ["account.signing_key", {}, "/v5/accounts/http_signing_key"],
  ["account.sandbox_recipients", {}, "/v5/sandbox/auth_recipients"],
  ["account.sending_limit", {}, "/v5/accounts/limit/custom/monthly"],
  ["account.ip_allowlist", {}, "/v2/ip_whitelist"],
  ["subaccounts.list", { query: { enabled: true } }, "/v5/accounts/subaccounts?limit=20&enabled=true"],
  ["subaccounts.get", { path: { subaccount_id: "s1" } }, "/v5/accounts/subaccounts/s1"],
  ["subaccounts.sending_limit", { path: { subaccount_id: "s1" } }, "/v5/accounts/subaccounts/s1/limit/custom/monthly"],
  ["keys.list", { query: { kind: "user" } }, "/v1/keys?kind=user"],
  ["credentials.list", { path: { domain_name: D } }, "/v3/domains/mg.a.com/credentials?limit=20"],
  ["users.list", { query: { role: "admin" } }, "/v5/users?limit=20&role=admin"],
  ["users.get", { path: { user_id: "u1" } }, "/v5/users/u1"],
  ["users.me", {}, "/v5/users/me"],
];

const METRICS = { metrics: ["delivered_count"], pagination: { limit: 5 } };
/** [action, body entered, path, body sent] */
const QUERIES: [string, Record<string, unknown>, string, Record<string, unknown>][] = [
  ["logs.list", { events: ["failed"] }, "/v1/analytics/logs", { duration: "1d", events: ["failed"] }],
  ["metrics.query", METRICS, "/v1/analytics/metrics", METRICS],
  ["metrics.usage", METRICS, "/v1/analytics/usage/metrics", METRICS],
  ["bounce_classification.query", METRICS, "/v2/bounce-classification/metrics", METRICS],
  ["tags.list", { tag: "new", pagination: {} }, "/v1/analytics/tags", { tag: "new", pagination: { limit: 20 } }],
];

describe("Mailgun read actions", () => {
  it.each(GETS)("MG-3.2 MG-3.7 %s builds its request", (id, input, expected) => {
    const request = build(id, input);
    const url = mailgunUrl(request, { apiKey: "k", region: "us" });
    expect(`${request.method} ${url.pathname}${url.search}`).toBe(`GET ${expected}`);
    expect(request.body).toBeUndefined();
  });

  it.each(QUERIES)("MG-3.2 %s sends its query over POST", (id, body, path, sent) => {
    expect(build(id, { body })).toEqual({ method: "POST", path, query: {}, body: sent });
  });

  it("MG-7.1 the cases above cover every action", () => {
    const tested = [...GETS, ...QUERIES].map(([id]) => id).sort();
    expect(tested).toEqual(mailgunActions.map((a) => a.id).sort());
  });

  it("MG-3.2 every Phase A action is a read, so none asks for confirmation", () => {
    expect(new Set(mailgunActions.map((a) => a.kind))).toEqual(new Set(["read"]));
  });

  it("MG-3.5 no action is marked unavailable in advance", () => {
    expect(mailgunActions.filter((a) => a.availableTo)).toEqual([]);
  });

  it("MG-4.1 MG-4.2 every list has columns, and every action with a page size is paged", () => {
    for (const a of mailgunActions) {
      if (a.result?.listPath) expect(a.result.columns?.length, a.id).toBeGreaterThan(0);
      const inputs = { ...a.params.query?.shape, ...(a.method === "POST" ? { limit: true } : {}) };
      if ("limit" in inputs || "Limit" in inputs) expect(a.result?.pagination, a.id).toBe("cursor");
      else expect(a.result?.pagination, a.id).toBeUndefined();
    }
  });

  it("MG-4.4 links names and IDs to their Get actions", () => {
    const links = (id: string) => mailgunActions.find((a) => a.id === id)?.result?.links;
    expect(links("domains.list")).toEqual([{ field: "name", actionId: "domains.get", param: "name" }]);
    expect(links("events.list")).toEqual([{ field: "key", actionId: "messages.get", param: "storage_key" }]);
    expect(links("templates.list")).toEqual([{ field: "name", actionId: "templates.get", param: "template_name" }]);
  });
});
