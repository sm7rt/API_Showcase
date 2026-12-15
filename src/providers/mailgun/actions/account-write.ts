/** Changing tags, alerts, limits, the account, subaccounts, keys and credentials (task M2.7). */
import { z } from "zod";
import type { ActionDef } from "@/core/provider";
import { atLeastOne, domain, jsonChoices, jsonObject, jsonTexts, optionalFlag, optionalText, text } from "../schemas";
import { destroy, write } from "./builders";

const COMPARATORS = ["=", "!=", "<", "<=", ">", ">="] as const;
const DIMENSIONS = ["domain", "ip", "ip_pool", "recipient_provider", "subaccount"] as const;
const CHANNELS = ["email", "slack", "webhook"] as const;
const LIMIT_METRICS = ["email_preview_success_count", "seed_test_count"] as const;

const alertName = text("Alert name", "high-bounce-rate");
const limitName = text("Limit name", "monthly-previews");
const alertId = text("Alert ID", "00000000-0000-0000-0000-000000000000");
const subaccount_id = text("Subaccount ID", "646d00a1b32c35364a2ad34f");
const eventType = text("Event type", "ip_listed");
const emails = jsonTexts('Email addresses as a JSON list, e.g. ["jo@example.com"]');

/** Send alerts and limit thresholds share everything but their metrics and channels. */
const threshold = <T extends readonly [string, ...string[]]>(name: z.ZodType, metrics: T) => ({
  name,
  metric: z.enum(metrics).describe("What to watch"),
  comparator: z.enum(COMPARATORS).describe("How to compare the metric with the limit"),
  limit: text("Limit", "0.05"),
  dimension: z.enum(DIMENSIONS).describe("Group the metric by this"),
  period: optionalText("Time span to measure, e.g. 1h or 1d"),
  description: optionalText("Description"),
  filters: z
    .array(
      z.object({
        dimension: z.enum(DIMENSIONS),
        comparator: z.enum([...COMPARATORS, "contains", "not contains"]),
        values: z.array(z.string()).min(1),
      }),
    )
    .optional()
    .describe('Filters as a JSON list, e.g. [{"dimension":"domain","comparator":"=","values":["mg.example.com"]}]')
    .meta({ "x-widget": "json" }),
});
const sendAlert = {
  ...threshold(alertName, ["hard_bounce_rate", "temporary_fail_rate", "delivered_rate", "complained_rate"]),
  alert_channels: jsonChoices("Channels to notify", CHANNELS).optional(),
};
const limitThreshold = threshold(limitName, LIMIT_METRICS);
const REPLACES = "This replaces the whole record, so fill in every field you want to keep.";

const metricLimit = {
  metric: z.enum(LIMIT_METRICS).describe("What to limit"),
  limit: text("Limit", "200"),
  subaccount_id,
};
const percent = (which: string, fallback: number) =>
  z.number().int().min(1).max(99).optional().describe(`${which} warning at this percentage of the limit; ${fallback} when left empty`);
const limitWarnings = {
  alert_channels: jsonChoices("Channels to notify", CHANNELS),
  warning_perc_one: percent("First", 50),
  warning_perc_two: percent("Second", 75),
};
const alertSetting = {
  event_type: eventType,
  channel: z.enum(CHANNELS).describe("How to notify"),
  settings: jsonObject('Channel details: {"url":"https://…"} for webhook, {"emails":["jo@example.com"]} for email, {"channel_ids":["C0123"]} for slack'),
};

const feature = (what: string) => jsonObject(`${what}, e.g. {"enabled":true}`).optional();
const monthlyLimit = z.number().int().min(0).describe("Emails per month");

export const accountWriteActions: ActionDef[] = [
  write("PUT", {
    id: "tags.update",
    name: "Update a tag",
    description: "Change a tag's description.",
    category: "Tags",
    path: "/v1/analytics/tags",
    body: { tag: text("Tag", "newsletter"), description: text("Description", "Monthly newsletter") },
    as: "json",
  }),
  destroy("DELETE", {
    id: "tags.delete",
    name: "Delete a tag",
    description: "Delete a tag from the account.",
    category: "Tags",
    path: "/v1/analytics/tags",
    body: { tag: text("Tag", "newsletter") },
    as: "json",
  }),
  write("POST", {
    id: "send_alerts.create",
    name: "Create a send alert",
    description: "Get notified when a sending rate passes a limit.",
    category: "Alerts",
    path: "/v1/thresholds/alerts/send",
    body: sendAlert,
    as: "json",
  }),
  write("PUT", {
    id: "send_alerts.update",
    name: "Update a send alert",
    description: REPLACES,
    category: "Alerts",
    path: "/v1/thresholds/alerts/send/{name}",
    params: { name: alertName },
    body: sendAlert,
    as: "json",
  }),
  destroy("DELETE", {
    id: "send_alerts.delete",
    name: "Delete a send alert",
    description: "Remove one send alert.",
    category: "Alerts",
    path: "/v1/thresholds/alerts/send/{name}",
    params: { name: alertName },
  }),
  write("POST", {
    id: "alerts.create",
    name: "Add an alert",
    description: "Send an event to a webhook, email addresses or Slack.",
    category: "Alerts",
    path: "/v1/alerts/settings/events",
    body: alertSetting,
    as: "json",
  }),
  write("PUT", {
    id: "alerts.update",
    name: "Update an alert",
    description: "Change an alert. For a webhook, Mailgun first checks that the URL answers.",
    category: "Alerts",
    path: "/v1/alerts/settings/events/{id}",
    params: { id: alertId },
    body: alertSetting,
    as: "json",
  }),
  destroy("DELETE", {
    id: "alerts.delete",
    name: "Delete an alert",
    description: "Remove one alert.",
    category: "Alerts",
    path: "/v1/alerts/settings/events/{id}",
    params: { id: alertId },
  }),
  destroy("PUT", {
    id: "alerts.reset_signing_key",
    name: "Reset the alert signing key",
    description: "Replace the key that signs alert webhooks. Receivers must switch to the new key.",
    category: "Alerts",
    path: "/v1/alerts/settings/webhooks/signing_key",
  }),
  write("POST", {
    id: "alerts.test_webhook",
    name: "Send a test alert to a webhook",
    description: "Send sample data to a URL.",
    category: "Alerts",
    path: "/v1/alerts/webhooks/test",
    body: { event_type: eventType, url: text("URL", "https://example.com/alerts") },
    as: "json",
  }),
  write("POST", {
    id: "alerts.test_email",
    name: "Send a test alert by email",
    description: "Email sample data to addresses.",
    category: "Alerts",
    path: "/v1/alerts/email/test",
    body: { event_type: eventType, emails },
    as: "json",
  }),
  write("POST", {
    id: "alerts.test_slack",
    name: "Send a test alert to Slack",
    description: "Post sample data to Slack channels.",
    category: "Alerts",
    path: "/v1/alerts/slack/test",
    body: { event_type: eventType, channel_ids: jsonTexts('Channel IDs as a JSON list, e.g. ["C0123"]; the alert\'s own when left empty').optional() },
    as: "json",
  }),
  write("PUT", {
    id: "alerts.slack.update",
    name: "Update Slack settings",
    description: "Connect alerts to a Slack workspace with a bot token.",
    category: "Alerts",
    path: "/v1/alerts/settings/slack",
    body: {
      token: text("Slack bot token", "xoxb-…"),
      team_id: optionalText("Workspace ID"),
      team_name: optionalText("Workspace name"),
      scope: optionalText("Scopes of the token"),
    },
    as: "json",
    sensitive: ["token"],
  }),
  destroy("DELETE", {
    id: "alerts.slack.delete",
    name: "Delete Slack settings",
    description: "Remove the Slack settings and Slack alerts. The Slack token stays valid.",
    category: "Alerts",
    path: "/v1/alerts/settings/slack",
  }),
  destroy("DELETE", {
    id: "alerts.slack.revoke",
    name: "Revoke the Slack token",
    description: "Revoke the token and remove the Slack settings. This affects every Mailgun account on the same Slack workspace.",
    category: "Alerts",
    path: "/v1/alerts/slack/oauth",
  }),
  write("POST", {
    id: "limits.create",
    name: "Create a limit threshold",
    description: "Limit the use of email previews or seed tests.",
    category: "Limits",
    path: "/v1/thresholds/limits",
    body: limitThreshold,
    as: "json",
  }),
  write("PUT", {
    id: "limits.update",
    name: "Update a limit threshold",
    description: REPLACES,
    category: "Limits",
    path: "/v1/thresholds/limits/{name}",
    params: { name: limitName },
    body: limitThreshold,
    as: "json",
  }),
  destroy("DELETE", {
    id: "limits.delete",
    name: "Delete a limit threshold",
    description: "Remove one limit threshold.",
    category: "Limits",
    path: "/v1/thresholds/limits/{name}",
    params: { name: limitName },
  }),
  write("POST", {
    id: "limits.metric.create",
    name: "Create a subaccount's metric limit",
    description: "Limit one metric for a subaccount. Set up the limit warnings first.",
    category: "Limits",
    path: "/v2/thresholds/limits",
    body: metricLimit,
    as: "json",
  }),
  write("PUT", {
    id: "limits.metric.update",
    name: "Update a subaccount's metric limit",
    description: "Change the limit of one metric for a subaccount.",
    category: "Limits",
    path: "/v2/thresholds/limits/{metric}",
    params: { metric: metricLimit.metric },
    body: metricLimit,
    as: "json",
  }),
  destroy("DELETE", {
    id: "limits.metric.delete",
    name: "Delete a metric limit",
    description: "Remove the account's limit on one metric.",
    category: "Limits",
    path: "/v2/thresholds/limits/{metric}",
    params: { metric: metricLimit.metric },
  }),
  write("POST", {
    id: "limits.warnings.create",
    name: "Create limit warnings",
    description: "Choose who is warned, and when, as limits fill up.",
    category: "Limits",
    path: "/v2/thresholds/limits-primary",
    body: limitWarnings,
    as: "json",
  }),
  write("PUT", {
    id: "limits.warnings.update",
    name: "Update limit warnings",
    description: "Change who is warned, and when, as limits fill up.",
    category: "Limits",
    path: "/v2/thresholds/limits-primary",
    body: limitWarnings,
    as: "json",
  }),
  destroy("DELETE", {
    id: "limits.warnings.delete",
    name: "Delete limit warnings",
    description: "Stop warning as limits fill up.",
    category: "Limits",
    path: "/v2/thresholds/limits-primary",
  }),
  write("PUT", {
    id: "account.update",
    name: "Update account settings",
    description: "Change the account's name or dashboard session settings. Fields left empty stay as they are.",
    category: "Account",
    path: "/v5/accounts",
    query: atLeastOne({
      name: optionalText("Account name"),
      inactive_session_timeout: z.number().int().min(0).optional().describe("Dashboard log-out after inactivity"),
      absolute_session_timeout: z.number().int().min(0).optional().describe("Longest dashboard session"),
      logout_redirect_url: optionalText("URL to open after log-out"),
    }),
  }),
  write("PUT", {
    id: "account.update_features",
    name: "Update account features",
    description: "Turn account features on or off.",
    category: "Account",
    path: "/v5/accounts/features",
    body: atLeastOne({
      webhooks_redact_pii: feature("Remove personal data from webhooks"),
      ai_insights: feature("AI insights"),
      spam_content_check_ai_analysis: feature("AI analysis in spam content checks"),
    }),
    as: "form",
  }),
  destroy("POST", {
    id: "account.reset_signing_key",
    name: "Regenerate the webhook signing key",
    description: "Replace the key that signs webhooks. Receivers reject webhooks until they use the new key. The result is a secret.",
    category: "Account",
    path: "/v5/accounts/http_signing_key",
  }),
  write("POST", {
    id: "account.resend_activation",
    name: "Resend the activation email",
    description: "Email the account owner a new activation link.",
    category: "Account",
    path: "/v5/accounts/resend_activation_email",
  }),
  write("POST", {
    id: "account.sandbox_recipients.add",
    name: "Add a sandbox recipient",
    description: "Let an address receive mail from the sandbox domain.",
    category: "Account",
    path: "/v5/sandbox/auth_recipients",
    query: { email: text("Email", "jo@example.com") },
  }),
  destroy("DELETE", {
    id: "account.sandbox_recipients.delete",
    name: "Remove a sandbox recipient",
    description: "Stop an address from receiving mail from the sandbox domain.",
    category: "Account",
    path: "/v5/sandbox/auth_recipients/{email}",
    params: { email: text("Email", "jo@example.com") },
  }),
  write("PUT", {
    id: "account.sending_limit.set",
    name: "Set the monthly sending limit",
    description: "Limit the account's emails per month. Mailgun disables sending once it is reached.",
    category: "Account",
    path: "/v5/accounts/limit/custom/monthly",
    query: { limit: monthlyLimit },
  }),
  destroy("DELETE", {
    id: "account.sending_limit.delete",
    name: "Delete the monthly sending limit",
    description: "Remove the account's custom monthly limit.",
    category: "Account",
    path: "/v5/accounts/limit/custom/monthly",
  }),
  write("PUT", {
    id: "account.enable_sending",
    name: "Re-enable sending",
    description: "Turn sending back on after the monthly limit disabled it.",
    category: "Account",
    path: "/v5/accounts/limit/custom/enable",
  }),
  write("POST", {
    id: "account.ip_allowlist.add",
    name: "Add to the IP allowlist",
    description: "Allow an IP address to use the account's API. Once the list has entries, other addresses may be refused, this app's included.",
    category: "Account",
    path: "/v2/ip_whitelist",
    body: { address: text("IP address or range", "192.0.2.10"), description: optionalText("Description") },
  }),
  write("PUT", {
    id: "account.ip_allowlist.update",
    name: "Update an IP allowlist entry",
    description: "Change an entry's description.",
    category: "Account",
    path: "/v2/ip_whitelist",
    body: { address: text("IP address or range", "192.0.2.10"), description: optionalText("Description; cleared when left empty") },
  }),
  destroy("DELETE", {
    id: "account.ip_allowlist.delete",
    name: "Delete from the IP allowlist",
    description: "Remove an address from the account's API allowlist.",
    category: "Account",
    path: "/v2/ip_whitelist",
    query: { address: text("IP address or range", "192.0.2.10") },
  }),
  write("POST", {
    id: "subaccounts.create",
    name: "Create a subaccount",
    description: "Add a subaccount.",
    category: "Subaccounts",
    path: "/v5/accounts/subaccounts",
    query: { name: text("Name", "Acme EU") },
  }),
  destroy("POST", {
    id: "subaccounts.disable",
    name: "Disable a subaccount",
    description: "Stop a subaccount from sending.",
    category: "Subaccounts",
    path: "/v5/accounts/subaccounts/{subaccount_id}/disable",
    params: { subaccount_id },
    query: { reason: optionalText("Reason"), note: optionalText("Note") },
  }),
  write("POST", {
    id: "subaccounts.enable",
    name: "Enable a subaccount",
    description: "Let a disabled subaccount send again.",
    category: "Subaccounts",
    path: "/v5/accounts/subaccounts/{subaccount_id}/enable",
    params: { subaccount_id },
  }),
  write("PUT", {
    id: "subaccounts.sending_limit.set",
    name: "Set a subaccount's monthly sending limit",
    description: "Limit a subaccount's emails per month.",
    category: "Subaccounts",
    path: "/v5/accounts/subaccounts/{subaccount_id}/limit/custom/monthly",
    params: { subaccount_id },
    query: { limit: monthlyLimit },
  }),
  destroy("DELETE", {
    id: "subaccounts.sending_limit.delete",
    name: "Delete a subaccount's monthly sending limit",
    description: "Remove a subaccount's custom monthly limit.",
    category: "Subaccounts",
    path: "/v5/accounts/subaccounts/{subaccount_id}/limit/custom/monthly",
    params: { subaccount_id },
  }),
  write("PUT", {
    id: "subaccounts.update_features",
    name: "Update subaccount features",
    description: "Turn a subaccount's features on or off.",
    category: "Subaccounts",
    path: "/v5/accounts/subaccounts/{subaccount_id}/features",
    params: { subaccount_id },
    body: atLeastOne({
      sending: feature("Sending"),
      email_preview: feature("Email previews"),
      inbox_placement: feature("Inbox placement tests"),
      validations: feature("Email validation"),
      validations_bulk: feature("Bulk email validation"),
    }),
    as: "form",
  }),
  write("POST", {
    id: "keys.create",
    name: "Create an API key",
    description: "Create a key. The result shows it once and is a secret.",
    category: "Keys and credentials",
    path: "/v1/keys",
    body: z
      .object({
        role: z.enum(["admin", "basic", "developer", "sending"]).describe("What the key may do. basic means Analyst; sending is for domain keys"),
        kind: z.enum(["domain", "user", "web"]).optional().describe("user when left empty"),
        description: optionalText("Description"),
        domain_name: optionalText("Domain, for domain keys"),
        expiration: z.number().int().min(1).optional().describe("Lifetime in seconds; never expires when left empty"),
        user_id: optionalText("User ID, for web keys"),
        user_name: optionalText("User name"),
        email: optionalText("User email, for web keys"),
      })
      .refine((v) => v.kind !== "domain" || v.domain_name, { path: ["domain_name"], error: "Domain keys need a domain" }),
  }),
  destroy("DELETE", {
    id: "keys.delete",
    name: "Delete an API key",
    description: "Delete a key. Anything using it stops working, this app included if it is the connected key.",
    category: "Keys and credentials",
    path: "/v1/keys/{key_id}",
    params: { key_id: text("Key ID", "e2153fd0-e0277777") },
  }),
  destroy("POST", {
    id: "keys.regenerate_public",
    name: "Regenerate the public key",
    description: "Replace the account's public API key. Anything using the old one stops working.",
    category: "Keys and credentials",
    path: "/v1/keys/public",
  }),
  write("POST", {
    id: "credentials.create",
    name: "Create SMTP credentials",
    description: "Add an SMTP login to a domain. Without a password, Mailgun generates one and the result shows it.",
    category: "Keys and credentials",
    path: "/v3/domains/{domain_name}/credentials",
    params: { domain_name: domain },
    body: {
      login: text("Login", "jo@mg.example.com"),
      password: optionalText("Password"),
      system: optionalFlag("System credentials"),
    },
    sensitive: ["password"],
  }),
  write("PUT", {
    id: "credentials.update",
    name: "Change an SMTP password",
    description: "Set a new password. Without one, Mailgun generates it and the result shows it.",
    category: "Keys and credentials",
    path: "/v3/domains/{domain_name}/credentials/{spec}",
    params: { domain_name: domain, spec: text("Login", "jo") },
    body: { password: optionalText("New password") },
    sensitive: ["password"],
  }),
  destroy("DELETE", {
    id: "credentials.delete",
    name: "Delete an SMTP login",
    description: "Remove one SMTP login of a domain.",
    category: "Keys and credentials",
    path: "/v3/domains/{domain_name}/credentials/{spec}",
    params: { domain_name: domain, spec: text("Login", "jo") },
  }),
  destroy("DELETE", {
    id: "credentials.delete_all",
    name: "Delete all SMTP logins",
    description: "Remove every SMTP login of a domain.",
    category: "Keys and credentials",
    path: "/v3/domains/{domain_name}/credentials",
    params: { domain_name: domain },
  }),
];
