/**
 * Transfers, authorizations and 3D Secure: Phase A reads (FINIX-3.1), Phase B
 * writes (FINIX-3.2) and the Phase C additions (FINIX-7).
 */
import { z } from "zod";
import type { ActionDef } from "@/core/provider";
import {
  amount,
  currency,
  finixId,
  idempotencyId,
  listQuery,
  optionalText,
  statementDescriptor,
  tags,
} from "../schemas";
import { CREATED, ID, col, getAction, idParam, jsonArray, jsonObject, listAction } from "./builders";

const STATES = ["PENDING", "SUCCEEDED", "FAILED", "CANCELED", "UNKNOWN"] as const;
const state = z.enum(STATES).optional().describe("Only items in this state");
const merchant = finixId("Merchant", "MUcKVG6tSKCH64P3XXx5cYFu").optional();

const TRANSFER_EXAMPLE = "TR5vC8e7b6mKvqyt8GGgBgik";
const AUTHORIZATION_EXAMPLE = "AUoR9GcxgVKXKsPAohCS5Fxn";

const MERCHANT_EXAMPLE = "MUcKVG6tSKCH64P3XXx5cYFu";
const INSTRUMENT_EXAMPLE = "PIe2YvpcjvoVJ6PzoRPBK137";
const optionalJson = (description: string) => jsonObject(description).optional();
const splitTransfers = jsonArray(
  'Split the amount between merchants, e.g. [{"merchant": "MU…", "amount": 600}, {"merchant": "MU…", "amount": 400}]',
).optional();
const processor = z.enum(["DUMMY_V1", "FINIX_V1"]).optional().describe("Processor; needed for bank (ACH) transfers");
const fundsFlowType = z.enum(["GENERAL_PAYOUT", "ME_TO_ME", "GOVERNMENT"]).optional().describe("Kind of funds flow");

/** Fields a sale and an authorization share (design §3 Phase B, Phase C). */
const chargeFields = {
  merchant: finixId("Merchant", MERCHANT_EXAMPLE),
  source: finixId("Payment instrument", INSTRUMENT_EXAMPLE).describe(
    `The buyer's payment instrument (card or bank account) ID, e.g. ${INSTRUMENT_EXAMPLE}`,
  ),
  amount,
  currency,
  idempotency_id: idempotencyId,
  statement_descriptor: statementDescriptor,
  tags: tags.optional(),
  // Phase C: advanced, all optional.
  "3d_secure_session": optionalText("3D Secure session ID, from Create a 3D Secure session"),
  security_code: z.string().trim().regex(/^\d{3,4}$/, { error: "3 or 4 digits" }).optional().describe("Card security code (CVV)"),
  partial_authorization: z.boolean().optional().describe("Accept approval for less than the full amount"),
  ip_address_v4: z.ipv4().optional().describe("The buyer's IP address"),
  "3d_secure_authentication": optionalJson("3D Secure results from your own provider"),
  additional_buyer_charges: optionalJson('Surcharges, e.g. {"surcharge_amount": 100}'),
  additional_purchase_data: optionalJson("Level 2/3 data: tax, customer reference, items"),
  credential_on_file: optionalJson('Stored-card use, e.g. {"payment_type": "RECURRING", "initiated_by": "MERCHANT"}'),
  additional_lodging_data: optionalJson("Hotel stay details"),
  additional_motor_vehicle_rental_data: optionalJson("Car rental details"),
};
/** CORE-3.7: never echo these back. */
const chargeSensitive = ["security_code"];
const transferColumns = [
  ID,
  col("state", "State"),
  col("type", "Type"),
  col("amount", "Amount"),
  col("currency", "Currency"),
  col("merchant", "Merchant"),
  CREATED,
];

export const transferActions: ActionDef[] = [
  listAction({
    id: "transfers.list",
    name: "List transfers",
    description: "Payments, refunds, payouts and fees. With no date filter Finix returns the last 30 days.",
    category: "Transfers",
    path: "/transfers",
    listKey: "transfers",
    columns: transferColumns,
    query: listQuery({
      state,
      type: optionalText("Transfer type, e.g. DEBIT, CREDIT, REVERSAL, FEE"),
      amount: z.number().int().min(0).optional().describe("Exact amount in cents").meta({ "x-unit": "cents" }),
      merchant,
      idempotency_id: optionalText("Idempotency ID sent when the transfer was created"),
    }),
  }),
  getAction({
    id: "transfers.get",
    name: "Get a transfer",
    description: "Fetch one transfer by ID.",
    category: "Transfers",
    path: "/transfers/{transfer_id}",
    param: "transfer_id",
    label: "Transfer",
    example: TRANSFER_EXAMPLE,
  }),
  listAction({
    id: "transfers.reversals.list",
    name: "List refunds of a transfer",
    description: "Reversals (refunds) created from one transfer.",
    category: "Transfers",
    path: "/transfers/{transfer_id}/reversals",
    listKey: "transfers",
    columns: transferColumns,
    pathParams: idParam("transfer_id", "Transfer", TRANSFER_EXAMPLE),
  }),
  {
    id: "transfers.create",
    name: "Create a payment (sale)",
    description: "Charge a payment instrument right away. This moves money.",
    category: "Transfers",
    kind: "destructive",
    method: "POST",
    path: "/transfers",
    params: {
      body: z.object({
        ...chargeFields,
        fee_profile: optionalText("Fee profile ID to use instead of the merchant's"),
        supplemental_fee: z.number().int().min(0).optional().describe("Extra fee in cents").meta({ "x-unit": "cents" }),
        split_transfers: splitTransfers,
      }),
    },
    sensitive: chargeSensitive,
  },
  {
    id: "transfers.refund",
    name: "Refund a transfer",
    description: "Refund all or part of a payment. Creates a REVERSAL transfer.",
    category: "Transfers",
    kind: "destructive",
    method: "POST",
    path: "/transfers/{transfer_id}/reversals",
    params: {
      path: idParam("transfer_id", "Transfer", TRANSFER_EXAMPLE),
      body: z.object({
        refund_amount: amount.describe("Amount to refund in cents, at most the transfer's amount"),
        split_transfers: splitTransfers,
        device: optionalText("Terminal ID, for a card-present refund"),
      }),
    },
  },
  {
    id: "transfers.update_tags",
    name: "Update a transfer's tags",
    description: "Replace the key–value tags on a transfer.",
    category: "Transfers",
    kind: "write",
    method: "PUT",
    path: "/transfers/{transfer_id}",
    params: {
      path: idParam("transfer_id", "Transfer", TRANSFER_EXAMPLE),
      body: z.object({ tags }),
    },
  },
  {
    id: "transfers.payout",
    name: "Pay out to a card or bank account",
    description: "Push money to a recipient's card or bank account. This moves money.",
    category: "Transfers",
    kind: "destructive",
    method: "POST",
    path: "/transfers",
    params: {
      body: z
        .object({
          destination: finixId("Payment instrument", INSTRUMENT_EXAMPLE).describe("The recipient's card or bank account ID"),
          amount,
          currency,
          operation_key: z.enum(["PUSH_TO_CARD", "PUSH_TO_ACH", "PUSH_TO_SAME_DAY_ACH"]).describe("How the money is sent"),
          processor,
          funds_flow_type: fundsFlowType,
          pull_transfer_id: optionalText("For a me-to-me payout: the transfer that pulled the funds"),
          idempotency_id: idempotencyId,
          tags: tags.optional(),
        })
        .refine((b) => b.operation_key === "PUSH_TO_CARD" || b.processor !== undefined, {
          path: ["processor"],
          error: "Bank payouts need a processor",
        }),
    },
  },
  {
    id: "transfers.pull",
    name: "Pull from a card or bank account",
    description: "Pull money from your own card or bank account (me-to-me). This moves money.",
    category: "Transfers",
    kind: "destructive",
    method: "POST",
    path: "/transfers",
    params: {
      body: z
        .object({
          source: finixId("Payment instrument", INSTRUMENT_EXAMPLE).describe("The card or bank account to pull from"),
          amount,
          currency,
          operation_key: z.enum(["PULL_FROM_CARD", "PULL_FROM_ACH", "PULL_FROM_SAME_DAY_ACH"]).describe("How the money is pulled"),
          processor,
          funds_flow_type: fundsFlowType,
          idempotency_id: idempotencyId,
          tags: tags.optional(),
        })
        .refine((b) => b.operation_key !== "PULL_FROM_SAME_DAY_ACH" || b.processor !== undefined, {
          path: ["processor"],
          error: "Same-day bank pulls need a processor",
        }),
    },
  },
  {
    id: "transfers.card_present",
    name: "Take a card-present payment",
    description: "Run a sale or an unreferenced refund on a Finix terminal. Needs a connected device.",
    category: "Transfers",
    kind: "destructive",
    method: "POST",
    path: "/transfers",
    params: {
      body: z.object({
        device: finixId("Device", "DVvNLW1EAQuRCjY2xVHxpNFV"),
        amount,
        currency,
        operation_key: z.enum(["CARD_PRESENT_SALE", "CARD_PRESENT_UNREFERENCED_REFUND"]).describe("Sale or refund"),
        identity: optionalText("Buyer identity ID"),
        receipt_options: optionalJson("Receipt delivery options"),
        tags: tags.optional(),
      }),
    },
  },
];

export const authorizationActions: ActionDef[] = [
  listAction({
    id: "authorizations.list",
    name: "List authorizations",
    description: "Card holds that can be captured or voided.",
    category: "Authorizations",
    path: "/authorizations",
    listKey: "authorizations",
    columns: [
      ID,
      col("state", "State"),
      col("amount", "Amount"),
      col("currency", "Currency"),
      col("is_void", "Voided"),
      col("transfer", "Captured transfer"),
      CREATED,
    ],
    query: listQuery({
      state,
      is_void: z.boolean().optional().describe("Only voided (true) or not voided (false) authorizations"),
      merchant,
    }),
  }),
  getAction({
    id: "authorizations.get",
    name: "Get an authorization",
    description: "Fetch one authorization by ID.",
    category: "Authorizations",
    path: "/authorizations/{authorization_id}",
    param: "authorization_id",
    label: "Authorization",
    example: AUTHORIZATION_EXAMPLE,
  }),
  {
    id: "authorizations.create",
    name: "Create an authorization (hold)",
    description: "Hold funds on a card. Capture it later to collect the money, or void it to release the hold.",
    category: "Authorizations",
    kind: "write",
    method: "POST",
    path: "/authorizations",
    params: {
      body: z.object({
        ...chargeFields,
        additional_healthcare_data: optionalJson("Healthcare (HSA/FSA) amounts"),
        receipt_options: optionalJson("Receipt delivery for card-present payments"),
      }),
    },
    sensitive: chargeSensitive,
  },
  {
    id: "authorizations.capture",
    name: "Capture an authorization",
    description: "Collect held funds. Creates a transfer and moves money.",
    category: "Authorizations",
    kind: "destructive",
    method: "PUT",
    path: "/authorizations/{authorization_id}",
    params: {
      path: idParam("authorization_id", "Authorization", AUTHORIZATION_EXAMPLE),
      body: z
        .object({
          capture_amount: amount.describe("Amount to capture in cents, at most the authorized amount"),
          fee: z
            .number()
            .int()
            .min(0)
            .optional()
            .describe("Your fee in cents, less than the capture amount")
            .meta({ "x-unit": "cents" }),
          split_transfers: splitTransfers,
        })
        .refine((b) => b.fee === undefined || b.fee < b.capture_amount, {
          path: ["fee"],
          error: "Fee must be less than the capture amount",
        }),
    },
  },
  {
    id: "authorizations.void",
    name: "Void an authorization",
    description: "Release the hold. A voided authorization can't be captured.",
    category: "Authorizations",
    kind: "destructive",
    method: "PUT",
    path: "/authorizations/{authorization_id}",
    params: { path: idParam("authorization_id", "Authorization", AUTHORIZATION_EXAMPLE) },
    fixedBody: { void_me: true },
  },
];

const THREE_DS_EXAMPLE = "3ds_session_8xmDvSmRwzzyUYqQmKjFuG";

/** FINIX-7: 3D Secure sessions authenticate a card before a sale or authorization. */
export const threeDSecureActions: ActionDef[] = [
  {
    id: "three_d_secure_sessions.create",
    name: "Create a 3D Secure session",
    description: "Start 3D Secure for a card or token. Pass the session ID to a sale or authorization.",
    category: "3D Secure",
    kind: "write",
    method: "POST",
    path: "/3d_secure_sessions",
    params: {
      body: z
        .object({
          merchant_id: finixId("Merchant", MERCHANT_EXAMPLE),
          amount,
          currency,
          payment_instrument_id: optionalText("Card payment instrument ID (or give a token)"),
          token_id: optionalText("Finix.js token ID (or give a payment instrument)"),
          redirect_url: z.url().optional().describe("Where the buyer returns after the challenge"),
          tags: tags.optional(),
        })
        .refine((b) => (b.payment_instrument_id === undefined) !== (b.token_id === undefined), {
          error: "Give either a payment instrument ID or a token ID",
        }),
    },
  },
  getAction({
    id: "three_d_secure_sessions.get",
    name: "Get a 3D Secure session",
    description: "Fetch one 3D Secure session by ID.",
    category: "3D Secure",
    path: "/3d_secure_sessions/{three_d_secure_session_id}",
    param: "three_d_secure_session_id",
    label: "3D Secure session",
    example: THREE_DS_EXAMPLE,
  }),
];

