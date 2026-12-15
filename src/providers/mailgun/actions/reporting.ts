/** Events, logs, metrics, tags and bounce classification (task M1.7). */
import { z } from "zod";
import type { ActionDef } from "@/core/provider";
import { domain, jsonObject, jsonTexts, limit, optionalFlag, optionalText } from "../schemas";
import { get, query } from "./builders";

// The core's date-time field sends ISO 8601, which Mailgun doesn't take here (design §3).
const start = optionalText("Start date in RFC 2822 format, e.g. Mon, 08 Jul 2024 00:00:00 -0000. Leave empty when using duration");
const end = optionalText("End date in RFC 2822 format; now when left empty");
const duration = (example: string) => optionalText(`Time span up to the end date, e.g. ${example}. Overrides the start date`);
const resolution = z.enum(["hour", "day", "month"]).optional().describe("Time step; Mailgun's default is day");
const pagination = (max: number, sort: string) =>
  z.object({ limit: limit(max), sort: optionalText(`Column and direction, e.g. ${sort}`) }).optional().describe("Page size and order");
const filter = (attribute: string) =>
  jsonObject(`Filter, e.g. {"AND":[{"attribute":"${attribute}","comparator":"=","values":[{"value":"example.com"}]}]}`).optional();
const include_subaccounts = optionalFlag("Include all subaccounts");

const metricsBody = (metrics: string) => ({
  duration: duration("7d"),
  start,
  end,
  resolution,
  metrics: jsonTexts(`Metrics as a JSON list, e.g. ${metrics}`),
  dimensions: jsonTexts('Group by, as a JSON list, e.g. ["time"] or ["domain"]').optional(),
  filter: filter("domain"),
  include_subaccounts,
  include_aggregates: optionalFlag("Add totals over all rows"),
  pagination: pagination(1000, "time:asc"),
});

export const reportingActions: ActionDef[] = [
  get({
    id: "events.list",
    name: "List events",
    description: "List what happened to a domain's messages. Mailgun keeps events for at least 3 days.",
    category: "Events and logs",
    path: "/v3/{domain_name}/events",
    params: { domain_name: domain },
    query: {
      limit: limit(300),
      event: optionalText("Event type, e.g. delivered, failed or opened"),
      begin: optionalText("Start time in epoch seconds, e.g. 1783900800"),
      end: optionalText("End time in epoch seconds"),
      ascending: z.enum(["yes", "no"]).optional().describe("Sort direction by time; needed when there is a begin but no end"),
      recipient: optionalText("Recipient address"),
      recipients: optionalText("Any recipient of a stored message"),
      from: optionalText("Address in the From header"),
      to: optionalText("Address in the To header"),
      subject: optionalText("Subject line"),
      "message-id": optionalText("Message ID returned when the email was sent"),
      list: optionalText("Mailing list address"),
      attachment: optionalText("Name of an attached file"),
      size: optionalText("Message size in bytes, or a range such as >10000"),
      tags: optionalText("Tag"),
      severity: z.enum(["temporary", "permanent"]).optional().describe("For failed events"),
    },
    list: {
      at: "items",
      paged: true,
      columns: [
        ["event", "Event"],
        ["timestamp", "Time (epoch)"],
        ["recipient", "Recipient"],
        ["message.headers.subject", "Subject"],
        ["severity", "Severity"],
        ["storage.key", "Storage key"],
      ],
    },
    links: { key: ["messages.get", "storage_key"] },
  }),
  query({
    id: "logs.list",
    name: "Search logs",
    description: "Search message logs across every domain in this region.",
    category: "Events and logs",
    path: "/v1/analytics/logs",
    body: {
      duration: z.string().trim().min(1).default("1d").describe("Time span up to the end date, e.g. 1d or 2h. Overrides the start date"),
      start,
      end,
      events: jsonTexts('Event types as a JSON list, e.g. ["failed","rejected"]').optional(),
      metric_events: jsonTexts('Metric events as a JSON list, e.g. ["hard_bounces"]').optional(),
      filter: filter("domain"),
      include_subaccounts,
      include_totals: optionalFlag("Count all matching entries"),
      pagination: pagination(1000, "timestamp:desc"),
    },
    list: {
      at: "items",
      paged: true,
      columns: [
        ["event", "Event"],
        ["@timestamp", "Time"],
        ["domain.name", "Domain"],
        ["recipient", "Recipient"],
        ["message.headers.subject", "Subject"],
        ["reason", "Reason"],
        ["storage.key", "Storage key"],
      ],
    },
    links: { key: ["messages.get", "storage_key"] },
  }),
  query({
    id: "metrics.query",
    name: "Query sending metrics",
    description: "Count or rate deliveries, opens, clicks, bounces and more.",
    category: "Metrics",
    path: "/v1/analytics/metrics",
    body: metricsBody('["accepted_count","delivered_count","failed_count"]'),
    list: {
      at: "items",
      paged: true,
      columns: [
        ["dimensions.0.display_value", "Group"],
        ["dimensions.1.display_value", "Second group"],
        ["metrics.accepted_count", "Accepted"],
        ["metrics.delivered_count", "Delivered"],
        ["metrics.failed_count", "Failed"],
        ["metrics", "All metrics"],
      ],
    },
  }),
  query({
    id: "metrics.usage",
    name: "Query usage metrics",
    description: "Count billable use: processed email, validations, previews and tests.",
    category: "Metrics",
    path: "/v1/analytics/usage/metrics",
    body: metricsBody('["processed_count","email_validation_count"]'),
    list: {
      at: "items",
      paged: true,
      columns: [
        ["dimensions.0.display_value", "Group"],
        ["metrics.processed_count", "Processed"],
        ["metrics.email_validation_count", "Validations"],
        ["metrics", "All metrics"],
      ],
    },
  }),
  query({
    id: "bounce_classification.query",
    name: "Query bounce classification",
    description: "Group bounces and delays by cause. Rows without any are left out.",
    category: "Metrics",
    path: "/v2/bounce-classification/metrics",
    body: {
      duration: duration("168h"),
      start,
      end,
      resolution,
      metrics: jsonTexts('Metrics as a JSON list, e.g. ["critical_bounce_count","classified_failures_count"]'),
      dimensions: jsonTexts('Group by, as a JSON list, e.g. ["entity-name","category"]').optional(),
      filter: filter("domain.name"),
      include_subaccounts,
      pagination: pagination(1000, "entity-name:asc"),
    },
    list: {
      at: "items",
      paged: true,
      columns: [
        ["entity-name", "Provider or filter"],
        ["category", "Category"],
        ["severity", "Severity"],
        ["criticality", "Criticality"],
        ["metrics", "Metrics"],
      ],
    },
  }),
  query({
    id: "tags.list",
    name: "List tags",
    description: "List the account's message tags, or search by prefix.",
    category: "Tags",
    path: "/v1/analytics/tags",
    body: {
      tag: optionalText("Tag or tag prefix"),
      include_metrics: optionalFlag("Add metrics for each tag; at most 20 items per page"),
      include_subaccounts,
      pagination: pagination(1000, "lastseen:desc"),
    },
    list: {
      at: "items",
      paged: true,
      columns: [
        ["tag", "Tag"],
        ["description", "Description"],
        ["first_seen", "First seen"],
        ["last_seen", "Last seen"],
      ],
    },
  }),
  get({
    id: "tags.limits",
    name: "Get the tag limit",
    description: "Show how many tags the account has and may have.",
    category: "Tags",
    path: "/v1/analytics/tags/limits",
  }),
];
