/** Transfers and authorizations: Phase A read actions (FINIX-3.1). */
import { z } from "zod";
import type { ActionDef } from "@/core/provider";
import { finixId, listQuery, optionalText } from "../schemas";
import { CREATED, ID, col, getAction, idParam, listAction } from "./builders";

const STATES = ["PENDING", "SUCCEEDED", "FAILED", "CANCELED", "UNKNOWN"] as const;
const state = z.enum(STATES).optional().describe("Only items in this state");
const merchant = finixId("Merchant", "MUcKVG6tSKCH64P3XXx5cYFu").optional();

const TRANSFER_EXAMPLE = "TR5vC8e7b6mKvqyt8GGgBgik";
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
    example: "AUoR9GcxgVKXKsPAohCS5Fxn",
  }),
];
