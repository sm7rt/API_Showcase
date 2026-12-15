/** Transfers and authorizations: Phase A reads (FINIX-3.1) and Phase B writes (FINIX-3.2). */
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
import { CREATED, ID, col, getAction, idParam, listAction } from "./builders";

const STATES = ["PENDING", "SUCCEEDED", "FAILED", "CANCELED", "UNKNOWN"] as const;
const state = z.enum(STATES).optional().describe("Only items in this state");
const merchant = finixId("Merchant", "MUcKVG6tSKCH64P3XXx5cYFu").optional();

const TRANSFER_EXAMPLE = "TR5vC8e7b6mKvqyt8GGgBgik";
const AUTHORIZATION_EXAMPLE = "AUoR9GcxgVKXKsPAohCS5Fxn";

/** Body shared by a sale and an authorization (design §3 Phase B). */
const chargeBody = z.object({
  merchant: finixId("Merchant", "MUcKVG6tSKCH64P3XXx5cYFu"),
  source: finixId("Payment instrument", "PIe2YvpcjvoVJ6PzoRPBK137").describe(
    "The buyer's payment instrument (card or bank account) ID, e.g. PIe2YvpcjvoVJ6PzoRPBK137",
  ),
  amount,
  currency,
  idempotency_id: idempotencyId,
  statement_descriptor: statementDescriptor,
  tags: tags.optional(),
});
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
    params: { body: chargeBody },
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
    params: { body: chargeBody },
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
