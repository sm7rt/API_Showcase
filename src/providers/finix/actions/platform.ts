/**
 * Webhooks, fees, subscriptions, plans, balances, users, split transfers and
 * transfer attempts: Phase A reads (FINIX-3.1), plus the webhook and
 * subscription writes of Phase B (FINIX-3.2).
 */
import { z } from "zod";
import type { ActionDef } from "@/core/provider";
import { finixId, listQuery } from "../schemas";
import { CREATED, ID, col, getAction, idParam, listAction } from "./builders";

const money = [col("amount", "Amount"), col("currency", "Currency")];

const WEBHOOK_EXAMPLE = "WHxxxxxxxxxxxxxxxxxxxxxx";
const SUBSCRIPTION_EXAMPLE = "subscription_cH1tBsoaxDEM1vDwFK4nd";

/** How Finix authenticates to the webhook URL (design §3 Phase B). */
export const webhookAuthentication = z
  .discriminatedUnion("type", [
    z.object({ type: z.literal("NONE") }),
    z.object({
      type: z.literal("BASIC"),
      basic: z.object({ username: z.string().min(1), password: z.string().min(1) }),
    }),
    z.object({ type: z.literal("BEARER"), bearer: z.object({ token: z.string().min(1) }) }),
  ])
  .describe('e.g. {"type": "BASIC", "basic": {"username": "…", "password": "…"}}; leave empty for none');

/** Which events a webhook receives; edited as JSON. */
export const enabledEvents = z
  .array(z.object({ entity: z.string().min(1), types: z.array(z.string().min(1)).min(1) }))
  .min(1)
  .describe('Leave empty for every event, or e.g. [{"entity": "transfer", "types": ["created", "updated"]}]')
  .meta({ "x-widget": "json" });

export const webhookActions: ActionDef[] = [
  listAction({
    id: "webhooks.list",
    name: "List webhooks",
    description: "Endpoints Finix sends event notifications to.",
    category: "Webhooks",
    path: "/webhooks",
    listKey: "webhooks",
    columns: [ID, col("url", "URL"), col("enabled", "Enabled"), CREATED],
    query: listQuery(),
  }),
  getAction({
    id: "webhooks.get",
    name: "Get a webhook",
    description: "Fetch one webhook by ID.",
    category: "Webhooks",
    path: "/webhooks/{webhook_id}",
    param: "webhook_id",
    label: "Webhook",
    example: WEBHOOK_EXAMPLE,
  }),
  {
    id: "webhooks.create",
    name: "Create a webhook",
    description:
      "Have Finix send event notifications to a URL. The response includes secret_signing_key: store it to check signatures.",
    category: "Webhooks",
    kind: "write",
    method: "POST",
    path: "/webhooks",
    params: {
      body: z.object({
        url: z.url({ protocol: /^https?$/ }).describe("Where Finix sends events, e.g. https://example.com/finix"),
        nickname: z.string().trim().min(1).optional().describe("A name to recognise the webhook by"),
        enabled_events: enabledEvents.optional(),
        authentication: webhookAuthentication.optional(),
      }),
    },
  },
  {
    id: "webhooks.set_enabled",
    name: "Enable or disable a webhook",
    description: "Disabled webhooks receive no events.",
    category: "Webhooks",
    kind: "write",
    method: "PUT",
    path: "/webhooks/{webhook_id}",
    params: {
      path: idParam("webhook_id", "Webhook", WEBHOOK_EXAMPLE),
      body: z.object({ enabled: z.boolean().describe("Yes to enable, No to disable") }),
    },
  },
];

export const feeActions: ActionDef[] = [
  listAction({
    id: "fees.list",
    name: "List fees",
    description: "Fees charged on transfers, settlements and other activity.",
    category: "Fees",
    path: "/fees",
    listKey: "fees",
    columns: [ID, col("fee_type", "Type"), ...money, col("linked_to", "Linked to"), col("merchant", "Merchant"), CREATED],
    query: listQuery({ linked_to: finixId("Linked resource", "TR5vC8e7b6mKvqyt8GGgBgik").optional() }),
  }),
  getAction({
    id: "fees.get",
    name: "Get a fee",
    description: "Fetch one fee by ID.",
    category: "Fees",
    path: "/fees/{fee_id}",
    param: "fee_id",
    label: "Fee",
    example: "FEpwpEHGfWtt44x4HBgJugUX",
  }),
];

export const subscriptionActions: ActionDef[] = [
  listAction({
    id: "subscriptions.list",
    name: "List subscriptions",
    description: "Recurring billing for buyers.",
    category: "Subscriptions",
    path: "/subscriptions",
    listKey: "subscriptions",
    columns: [ID, col("state", "State"), col("nickname", "Nickname"), ...money, col("billing_interval", "Interval"), CREATED],
    query: listQuery(),
  }),
  getAction({
    id: "subscriptions.get",
    name: "Get a subscription",
    description: "Fetch one subscription by ID.",
    category: "Subscriptions",
    path: "/subscriptions/{subscription_id}",
    param: "subscription_id",
    label: "Subscription",
    example: SUBSCRIPTION_EXAMPLE,
  }),
  {
    id: "subscriptions.cancel",
    name: "Cancel a subscription",
    description: "Stop a subscription for good. No further payments are taken.",
    category: "Subscriptions",
    kind: "destructive",
    method: "DELETE",
    path: "/subscriptions/{subscription_id}",
    params: { path: idParam("subscription_id", "Subscription", SUBSCRIPTION_EXAMPLE) },
  },
  listAction({
    id: "subscription_plans.list",
    name: "List subscription plans",
    description: "Templates that subscriptions are created from.",
    category: "Subscriptions",
    path: "/subscription_plans",
    listKey: "subscription_plans",
    columns: [ID, col("plan_name", "Plan"), col("state", "State"), ...money, col("billing_interval", "Interval"), CREATED],
    query: listQuery(),
  }),
];

export const balanceActions: ActionDef[] = [
  listAction({
    id: "balances.list",
    name: "List balances",
    description: "Funds held for your application or merchants.",
    category: "Balances",
    path: "/balances",
    listKey: "balances",
    columns: [
      ID,
      col("type", "Type"),
      col("available_amount", "Available"),
      col("pending_amount", "Pending"),
      col("posted_amount", "Posted"),
      col("currency", "Currency"),
    ],
    query: listQuery(),
  }),
  listAction({
    id: "balances.entries.list",
    name: "List a balance's entries",
    description: "Movements in and out of one balance.",
    category: "Balances",
    path: "/balances/{balance_id}/balance_entries",
    listKey: "balance_entries",
    columns: [ID, col("type", "Type"), col("state", "State"), ...money, col("entity_id", "Entity"), CREATED],
    pathParams: idParam("balance_id", "Balance", "balance_arFkdywwGfyyZefsw3z2bV"),
  }),
];

export const otherActions: ActionDef[] = [
  listAction({
    id: "users.list",
    name: "List API users",
    description: "API keys and dashboard users on your account.",
    category: "Users",
    path: "/users",
    listKey: "users",
    columns: [ID, col("role", "Role"), col("enabled", "Enabled"), CREATED],
    query: listQuery(),
  }),
  listAction({
    id: "split_transfers.list",
    name: "List split transfers",
    description: "Portions of a payment split between merchants.",
    category: "Transfers",
    path: "/split_transfers",
    listKey: "split_transfers",
    columns: [ID, ...money, col("merchant_id", "Merchant"), col("parent_transfer_id", "Parent transfer"), CREATED],
    query: listQuery(),
  }),
  getAction({
    id: "split_transfers.get",
    name: "Get a split transfer",
    description: "Fetch one split transfer by ID.",
    category: "Transfers",
    path: "/split_transfers/{split_transfer_id}",
    param: "split_transfer_id",
    label: "Split transfer",
    example: "split_transfer_3PEGDpj4KmWdojHG2fdtaR",
  }),
  listAction({
    id: "transfer_attempts.list",
    name: "List transfer attempts",
    description: "Payment attempts from checkout forms and payment links.",
    category: "Transfers",
    path: "/transfer_attempts",
    listKey: "transfer_attempts",
    columns: [ID, col("state", "State"), col("type", "Type"), ...money, col("merchant_id", "Merchant"), col("transfer_id", "Transfer"), CREATED],
    query: listQuery(),
  }),
  getAction({
    id: "transfer_attempts.get",
    name: "Get a transfer attempt",
    description: "Fetch one transfer attempt by ID.",
    category: "Transfers",
    path: "/transfer_attempts/{transfer_attempt_id}",
    param: "transfer_attempt_id",
    label: "Transfer attempt",
    example: "transfer_attempt_4dXq8FTZhFC3YzaWTrdBbu",
  }),
];
