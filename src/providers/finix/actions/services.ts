/**
 * Devices, gateway integrations, receipts, subscription and plan writes,
 * users, verifications and webhook updates (FINIX-7.1, task F4.7).
 */
import { z } from "zod";
import type { ActionDef } from "@/core/provider";
import { amount, finixId, listQuery, optionalText, tags } from "../schemas";
import { CREATED, ID, col, getAction, idParam, jsonArray, jsonObject, listAction, tagsAction } from "./builders";
import { enabledEvents, webhookAuthentication } from "./platform";

const DEVICE_EXAMPLE = "DVf2H8sh4LZZC52GTUrwCPPf";
const MERCHANT_EXAMPLE = "MUcKVG6tSKCH64P3XXx5cYFu";
const RECEIPT_EXAMPLE = "receipt_1";
const SUBSCRIPTION_EXAMPLE = "subscription_cH1tBsoaxDEM1vDwFK4nd";
const PLAN_EXAMPLE = "subscription_plan_cH1tBsoaxDEM1vDwFK4nd";

const deviceColumns = [ID, col("name", "Name"), col("model", "Model"), col("serial_number", "Serial"), col("enabled", "Enabled"), col("merchant", "Merchant"), CREATED];
const devicePath = idParam("device_id", "Device", DEVICE_EXAMPLE);
const subscriptionPath = idParam("subscription_id", "Subscription", SUBSCRIPTION_EXAMPLE);
const planPath = idParam("subscription_plan_id", "Subscription plan", PLAN_EXAMPLE);
const billingInterval = z
  .enum(["DAILY", "WEEKLY", "BIWEEKLY", "MONTHLY", "BIMONTHLY", "QUARTERLY", "SEMIYEARLY", "YEARLY", "BIYEARLY", "TRIYEARLY"])
  .describe("How often the buyer is charged");
const dateTime = (description: string) => z.iso.datetime({ offset: true }).optional().describe(description);
const deliveryMethods = jsonArray(
  'Where to send it, e.g. [{"type": "EMAIL", "destinations": ["jo@example.com"]}]',
);
const anyChange = <T extends Record<string, unknown>>(b: T) => Object.values(b).some((v) => v !== undefined);

export const deviceActions: ActionDef[] = [
  listAction({
    id: "devices.list",
    name: "List devices",
    description: "Card terminals and tap-to-pay phones.",
    category: "Devices",
    path: "/devices",
    listKey: "devices",
    columns: deviceColumns,
    query: listQuery({
      merchant_id: optionalText("Only this merchant's devices"),
      serial_number: optionalText("Only the device with this serial number"),
    }),
  }),
  {
    id: "devices.get",
    name: "Get a device",
    description: "Fetch one device by ID. Include the connection to check that it's online.",
    category: "Devices",
    kind: "read",
    method: "GET",
    path: "/devices/{device_id}",
    params: {
      path: devicePath,
      query: z.object({ include_connection: z.boolean().optional().describe("Also check whether the device is online") }),
    },
  },
  {
    id: "devices.update",
    name: "Update a device",
    description: "Activate, deactivate or cancel a device, or change its configuration.",
    category: "Devices",
    kind: "write",
    method: "PUT",
    path: "/devices/{device_id}",
    params: {
      path: devicePath,
      body: z
        .object({
          action: z.enum(["ACTIVATE", "DEACTIVATE", "CANCEL"]).optional().describe("What to do with the device"),
          configuration: jsonObject('Settings, e.g. {"idle_message": "Welcome", "surcharge_basis_points": 300}').optional(),
          tags: tags.optional(),
        })
        .refine(anyChange, { error: "Change at least one field" }),
    },
  },
  listAction({
    id: "devices.metrics.list",
    name: "List a device's metrics",
    description: "Connection, battery and app health reports from a device.",
    category: "Devices",
    path: "/devices/{device_id}/device_metrics",
    // Unverified: the Sandbox had no metrics; the reference repeats the device list's "devices".
    listKey: "device_metrics",
    columns: [ID, col("event_type", "Event"), col("connection", "Connection"), col("payment_app_state", "App state"), CREATED],
    pathParams: devicePath,
  }),
  {
    id: "merchants.devices.create",
    name: "Add a device to a merchant",
    description: "Register a card terminal or tap-to-pay phone for a merchant.",
    category: "Devices",
    kind: "write",
    method: "POST",
    path: "/merchants/{merchant_id}/devices",
    params: {
      path: idParam("merchant_id", "Merchant", MERCHANT_EXAMPLE),
      body: z.object({
        name: z.string().trim().min(1).describe("A name to recognise the device by"),
        model: z.enum(["IOS_TAP_TO_PAY", "PAX_A800", "PAX_A920PRO", "PAX_D135", "PAX_IM30"]).describe("Device model"),
        serial_number: z.string().trim().min(1).describe("Serial number on the device"),
        description: optionalText("Description"),
        integration_mode: z.enum(["PAYMENT_APP", "SDK"]).optional().describe("How your app talks to the device"),
        app_bundle_id: optionalText("iOS app bundle ID, for tap to pay"),
        configuration: jsonObject('Settings, e.g. {"allow_debit": true, "prompt_signature": "NEVER"}').optional(),
        tags: tags.optional(),
      }),
    },
  },
];

export const gatewayIntegrationActions: ActionDef[] = [
  listAction({
    id: "gateway_integrations.list",
    name: "List gateway integrations",
    description: "Connections to third-party gateways such as Cybersource.",
    category: "Gateway integrations",
    path: "/gateway_integrations",
    listKey: "gateway_integrations",
    columns: [ID, col("type", "Type"), col("state", "State"), col("linked_to", "Linked to"), CREATED],
    query: listQuery({ linked_to: finixId("Merchant or application", MERCHANT_EXAMPLE) }),
  }),
  getAction({
    id: "gateway_integrations.get",
    name: "Get a gateway integration",
    description: "Fetch one gateway integration by ID.",
    category: "Gateway integrations",
    path: "/gateway_integrations/{gateway_integration_id}",
    param: "gateway_integration_id",
    label: "Gateway integration",
    example: "gateway_integration_1",
  }),
  {
    id: "gateway_integrations.create",
    name: "Create a gateway integration",
    description: "Connect a merchant to a third-party gateway.",
    category: "Gateway integrations",
    kind: "write",
    method: "POST",
    path: "/gateway_integrations",
    params: {
      body: z.object({
        type: z.enum(["CYBERSOURCE"]).default("CYBERSOURCE").describe("Gateway"),
        email: z.email().optional().describe("Contact email for the gateway account"),
        linked_to: finixId("Merchant", MERCHANT_EXAMPLE).optional(),
        tags: tags.optional(),
      }),
    },
  },
];

export const receiptActions: ActionDef[] = [
  {
    id: "receipts.create",
    name: "Create a receipt",
    description: "Make a receipt for a payment, and optionally send it to the buyer.",
    category: "Receipts",
    kind: "write",
    method: "POST",
    path: "/receipts",
    params: {
      body: z.object({
        entity_id: finixId("Transfer or authorization", "TRm7ZwBLnQjEVDPmuiFK7nz"),
        send_receipt_to_buyer: z.boolean().describe("Send it to the buyer now"),
        requested_delivery_methods: deliveryMethods.optional(),
        items: jsonArray('Line items, e.g. [{"name": "Coffee", "quantity": 1, "price_details": {"sale_amount": 450}}]').optional(),
        amount_breakdown: jsonObject('Amounts, e.g. {"subtotal_amount": 450, "tip_amount": 50}').optional(),
        additional_details: jsonArray('Extra lines, e.g. [{"name": "Table", "value": "7"}]').optional(),
        customization_details: jsonObject('Look and feel, e.g. {"logo_file_id": "file_1"}').optional(),
      }),
    },
  },
  getAction({
    id: "receipts.get",
    name: "Get a receipt",
    description: "Fetch one receipt by ID.",
    category: "Receipts",
    path: "/receipts/{receipt_id}",
    param: "receipt_id",
    label: "Receipt",
    example: RECEIPT_EXAMPLE,
  }),
  listAction({
    id: "receipts.delivery_attempts.list",
    name: "List a receipt's delivery attempts",
    description: "Each time the receipt was sent, and whether it arrived.",
    category: "Receipts",
    path: "/receipts/{receipt_id}/delivery_attempts",
    // Unverified: the Sandbox had no receipts.
    listKey: "delivery_attempts",
    columns: [ID, col("type", "Type"), col("destination", "Destination"), col("state", "State"), CREATED],
    pathParams: idParam("receipt_id", "Receipt", RECEIPT_EXAMPLE),
  }),
  {
    id: "receipts.delivery_attempts.create",
    name: "Send a receipt",
    description: "Send an existing receipt by email or text message.",
    category: "Receipts",
    kind: "write",
    method: "POST",
    path: "/receipts/{receipt_id}/delivery_attempts",
    params: {
      path: idParam("receipt_id", "Receipt", RECEIPT_EXAMPLE),
      body: z.object({ requested_delivery_methods: deliveryMethods }),
    },
  },
];

export const subscriptionWriteActions: ActionDef[] = [
  {
    id: "subscriptions.create",
    name: "Create a subscription",
    description: "Charge a buyer on a schedule, from a plan or with its own amount and interval.",
    category: "Subscriptions",
    kind: "destructive",
    method: "POST",
    path: "/subscriptions",
    params: {
      body: z
        .object({
          linked_to: finixId("Merchant", MERCHANT_EXAMPLE),
          buyer_details: jsonObject('The buyer, e.g. {"identity_id": "ID1", "instrument_id": "PI1"}'),
          subscription_plan_id: optionalText("Plan to subscribe to; or give the amount, currency, interval and details below"),
          amount: amount.optional(),
          currency: z.enum(["USD", "CAD"]).optional().describe("Currency"),
          billing_interval: billingInterval.optional(),
          subscription_details: jsonObject('Without a plan, e.g. {"collection_method": "BILL_AUTOMATICALLY"}').optional(),
          nickname: optionalText("A name to recognise it by"),
          billing_cycle_day: z.number().int().min(1).max(31).optional().describe("Day of the month to charge, 1–31"),
          start_subscription_at: dateTime("When to start, e.g. 2027-01-01T00:00:00Z"),
          end_subscription_at: dateTime("When to stop"),
          total_billing_intervals: z.number().int().min(1).optional().describe("How many times to charge"),
          tags: tags.optional(),
        })
        .refine(
          (b) =>
            b.subscription_plan_id !== undefined ||
            (b.amount !== undefined && b.currency !== undefined && b.billing_interval !== undefined && b.subscription_details !== undefined),
          { error: "Give a plan ID, or the amount, currency, billing interval and subscription details" },
        ),
    },
    fixedBody: { linked_type: "MERCHANT" },
  },
  {
    id: "subscriptions.update",
    name: "Update a subscription",
    description: "Change the amount, billing day, buyer, plan or details.",
    category: "Subscriptions",
    kind: "write",
    method: "PUT",
    path: "/subscriptions/{subscription_id}",
    params: {
      path: subscriptionPath,
      body: z
        .object({
          amount: amount.optional(),
          billing_cycle_day: z.number().int().min(1).max(31).optional().describe("Day of the month to charge, 1–31"),
          nickname: optionalText("A name to recognise it by"),
          subscription_plan_id: optionalText("Move to this plan"),
          buyer_details: jsonObject('The buyer, e.g. {"instrument_id": "PI2"}').optional(),
          subscription_details: jsonObject('e.g. {"collection_method": "BILL_AUTOMATICALLY"}').optional(),
          tags: tags.optional(),
        })
        .refine(anyChange, { error: "Change at least one field" }),
    },
  },
  listAction({
    id: "subscriptions.balance_entries.list",
    name: "List a subscription's balance entries",
    description: "Credits applied to a subscription.",
    category: "Subscriptions",
    path: "/subscriptions/{subscription_id}/subscription_balance_entries",
    listKey: "subscription_balance_entries",
    columns: [ID, col("type", "Type"), col("amount", "Amount"), col("currency", "Currency"), col("description", "Description"), CREATED],
    pathParams: subscriptionPath,
  }),
  {
    id: "subscriptions.balance_entries.create",
    name: "Credit a subscription",
    description: "Add a credit that is used up before the buyer is charged again.",
    category: "Subscriptions",
    kind: "write",
    method: "POST",
    path: "/subscriptions/{subscription_id}/subscription_balance_entries",
    params: {
      path: subscriptionPath,
      body: z.object({
        amount,
        currency: z.enum(["USD"]).default("USD").describe("Currency"),
        description: optionalText("Why, e.g. Goodwill credit"),
        tags: tags.optional(),
      }),
    },
    fixedBody: { type: "CREDIT" },
  },
  tagsAction({
    id: "subscriptions.balance_entries.update_tags",
    name: "Update a subscription balance entry's tags",
    category: "Subscriptions",
    path: "/subscriptions/{subscription_id}/subscription_balance_entries/{subscription_balance_entry_id}",
    pathParams: z.object({
      subscription_id: finixId("Subscription", SUBSCRIPTION_EXAMPLE),
      subscription_balance_entry_id: finixId("Balance entry", "subscription_balance_entry_1"),
    }),
    noun: "subscription balance entry",
  }),
  getAction({
    id: "subscription_plans.get",
    name: "Get a subscription plan",
    description: "Fetch one subscription plan by ID.",
    category: "Subscriptions",
    path: "/subscription_plans/{subscription_plan_id}",
    param: "subscription_plan_id",
    label: "Subscription plan",
    example: PLAN_EXAMPLE,
  }),
  {
    id: "subscription_plans.create",
    name: "Create a subscription plan",
    description: "A template with an amount and interval that buyers can subscribe to.",
    category: "Subscriptions",
    kind: "write",
    method: "POST",
    path: "/subscription_plans",
    params: {
      body: z.object({
        plan_name: z.string().trim().min(1).describe("Plan name"),
        linked_to: finixId("Merchant", MERCHANT_EXAMPLE),
        amount,
        currency: z.enum(["USD"]).default("USD").describe("Currency"),
        billing_interval: billingInterval,
        billing_defaults: jsonObject('e.g. {"collection_method": "BILL_AUTOMATICALLY", "send_invoice": false}'),
        nickname: optionalText("A name to recognise it by"),
        description: optionalText("Description"),
        default_total_billing_intervals: z.number().int().min(1).optional().describe("How many times subscribers are charged"),
        discount_phase_defaults: jsonObject('e.g. {"amount": 500, "billing_interval_count": 3}').optional(),
        trial_defaults: jsonObject('e.g. {"interval_type": "DAY", "interval_count": 14}').optional(),
        tags: tags.optional(),
      }),
    },
    fixedBody: { linked_type: "MERCHANT" },
  },
  {
    id: "subscription_plans.update",
    name: "Update a subscription plan",
    description: "Change a plan's amount or details, or deactivate it.",
    category: "Subscriptions",
    kind: "write",
    method: "PUT",
    path: "/subscription_plans/{subscription_plan_id}",
    params: {
      path: planPath,
      body: z
        .object({
          amount: amount.optional(),
          description: optionalText("Description"),
          nickname: optionalText("A name to recognise it by"),
          state: z.enum(["ACTIVE", "INACTIVE"]).optional().describe("INACTIVE stops new subscriptions"),
          update_existing_subscriptions: z.boolean().optional().describe("Apply the new amount to current subscribers too"),
          tags: tags.optional(),
        })
        .refine(anyChange, { error: "Change at least one field" }),
    },
  },
];

export const accountActions: ActionDef[] = [
  getAction({
    id: "users.get",
    name: "Get an API user",
    description: "Fetch one API user by ID.",
    category: "Users",
    path: "/users/{user_id}",
    param: "user_id",
    label: "User",
    example: "USsRhsHYZGBPnQw8CByJyEQW",
  }),
  {
    id: "users.update",
    name: "Update an API user",
    description: "Disable an API user's keys, or change its tags.",
    category: "Users",
    kind: "write",
    method: "PUT",
    path: "/users/{user_id}",
    params: {
      path: idParam("user_id", "User", "USsRhsHYZGBPnQw8CByJyEQW"),
      body: z
        .object({ enabled: z.boolean().optional().describe("No to disable the keys"), tags: tags.optional() })
        .refine(anyChange, { error: "Change at least one field" }),
    },
  },
  getAction({
    id: "verifications.get",
    name: "Get a verification",
    description: "Fetch one verification by ID.",
    category: "Verifications",
    path: "/verifications/{verification_id}",
    param: "verification_id",
    label: "Verification",
    example: "VIjA6Wgmx3tEkXmgnT4Yfgvu",
  }),
  {
    id: "webhooks.update",
    name: "Update a webhook",
    description: "Change a webhook's URL, events or authentication, or rotate its signing secret.",
    category: "Webhooks",
    kind: "write",
    method: "PUT",
    path: "/webhooks/{webhook_id}",
    params: {
      path: idParam("webhook_id", "Webhook", "WHxxxxxxxxxxxxxxxxxxxxxx"),
      body: z
        .object({
          url: z.url({ protocol: /^https?$/ }).optional().describe("Where Finix sends events"),
          nickname: optionalText("A name to recognise the webhook by"),
          enabled: z.boolean().optional().describe("No to stop sending events"),
          enabled_events: enabledEvents.optional(),
          authentication: webhookAuthentication.optional(),
          generate_new_secret: z.boolean().optional().describe("Make a new signing secret"),
          previous_secret_active_hours: z
            .number()
            .int()
            .min(0)
            .max(24)
            .optional()
            .describe("With a new secret: hours the old one keeps working, 0–24"),
        })
        .refine(anyChange, { error: "Change at least one field" })
        .refine((b) => !b.generate_new_secret || b.previous_secret_active_hours !== undefined, {
          error: "Say how many hours the old secret keeps working",
          path: ["previous_secret_active_hours"],
        }),
    },
  },
];
