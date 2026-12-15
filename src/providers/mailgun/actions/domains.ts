/** Domains, their webhooks, tracking and keys, and messages (task M1.6). */
import { z } from "zod";
import type { ActionDef } from "@/core/provider";
import { domain, limit, optionalFlag, optionalText, text } from "../schemas";
import { get } from "./builders";

const DOMAIN_LINK = { name: ["domains.get", "name"] } satisfies Record<string, [string, string]>;
const WEBHOOK_TYPES = [
  "accepted",
  "clicked",
  "opened",
  "unsubscribed",
  "delivered",
  "permanent_fail",
  "temporary_fail",
  "complained",
] as const;
const KEY_COLUMNS: [string, string][] = [
  ["signing_domain", "Signing domain"],
  ["selector", "Selector"],
  ["dns_record.valid", "DNS valid"],
  ["dns_record.is_active", "Active"],
];

export const domainActions: ActionDef[] = [
  get({
    id: "domains.list",
    name: "List domains",
    description: "List the domains in this region.",
    category: "Domains",
    path: "/v4/domains",
    query: {
      limit: limit(1000),
      search: optionalText("Full or partial domain name"),
      state: z.enum(["active", "unverified", "disabled"]).optional().describe("Only domains in this state"),
      sort: z.enum(["name", "name:asc", "name:desc"]).optional().describe("Newest first when left empty"),
      authority: optionalText("Only domains with this DKIM authority"),
      include_subaccounts: optionalFlag("Also list domains of subaccounts"),
    },
    list: {
      at: "items",
      paged: true,
      columns: [
        ["name", "Domain"],
        ["state", "State"],
        ["type", "Type"],
        ["is_disabled", "Disabled"],
        ["created_at", "Created"],
      ],
    },
    links: DOMAIN_LINK,
  }),
  get({
    id: "domains.get",
    name: "Get a domain",
    description: "Show a domain's settings and the DNS records it needs.",
    category: "Domains",
    path: "/v4/domains/{name}",
    params: { name: domain },
  }),
  get({
    id: "domains.sending_queues",
    name: "Get sending queue status",
    description: "Show whether a domain's regular and scheduled queues are paused.",
    category: "Domains",
    path: "/v3/domains/{name}/sending_queues",
    params: { name: domain },
  }),
  get({
    id: "domains.tracking",
    name: "Get tracking settings",
    description: "Show a domain's open, click and unsubscribe tracking.",
    category: "Domains",
    path: "/v3/domains/{name}/tracking",
    params: { name: domain },
  }),
  get({
    id: "domains.tracking_certificate",
    name: "Get tracking certificate status",
    description: "Show the HTTPS certificate of a tracking domain.",
    category: "Domains",
    path: "/v2/x509/{domain}/status",
    params: { domain: text("Tracking domain", "email.mg.example.com") },
  }),
  get({
    id: "domain_webhooks.list",
    name: "List a domain's webhooks",
    description: "Show the webhook URLs of a domain for each event type.",
    category: "Webhooks",
    path: "/v3/domains/{domain}/webhooks",
    params: { domain },
  }),
  get({
    id: "domain_webhooks.get",
    name: "Get a domain webhook",
    description: "Show a domain's webhook URLs for one event type.",
    category: "Webhooks",
    path: "/v3/domains/{domain_name}/webhooks/{webhook_name}",
    params: { domain_name: domain, webhook_name: z.enum(WEBHOOK_TYPES).describe("Event type") },
  }),
  get({
    id: "account_webhooks.list",
    name: "List account webhooks",
    description: "List the webhooks that cover the whole account.",
    category: "Webhooks",
    path: "/v1/webhooks",
    query: { webhook_ids: optionalText("Only these webhook IDs, separated by commas") },
    list: {
      at: "webhooks",
      columns: [
        ["webhook_id", "ID"],
        ["url", "URL"],
        ["event_types", "Events"],
        ["description", "Description"],
        ["created_at", "Created"],
      ],
    },
    links: { webhook_id: ["account_webhooks.get", "webhook_id"] },
  }),
  get({
    id: "account_webhooks.get",
    name: "Get an account webhook",
    description: "Show one account webhook.",
    category: "Webhooks",
    path: "/v1/webhooks/{webhook_id}",
    params: { webhook_id: text("Webhook ID", "507f1f77bcf86cd799439011") },
  }),
  get({
    id: "dkim_keys.list",
    name: "List DKIM keys",
    description: "List the domain keys of every domain.",
    category: "Domain keys",
    path: "/v1/dkim/keys",
    query: {
      limit: limit(100),
      signing_domain: optionalText("Only keys of this signing domain"),
      selector: optionalText("Only keys with this selector"),
    },
    list: { at: "items", paged: true, columns: KEY_COLUMNS },
  }),
  get({
    id: "dkim_keys.list_for_domain",
    name: "List a domain's DKIM keys",
    description: "List the keys of one DKIM authority domain.",
    category: "Domain keys",
    path: "/v4/domains/{authority_name}/keys",
    params: { authority_name: domain },
    list: { at: "items", columns: KEY_COLUMNS },
  }),
  get({
    id: "messages.get",
    name: "Get a stored email",
    description: "Fetch a sent or received email while Mailgun still stores it.",
    category: "Messages",
    path: "/v3/domains/{domain_name}/messages/{storage_key}",
    params: {
      domain_name: domain,
      storage_key: z.string().trim().min(1, { error: "Storage key is required" }).describe("The storage.key value of one of the email's events"),
    },
  }),
];
