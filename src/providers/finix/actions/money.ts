/**
 * Settlements, the settlement queue, balances, fees, fee profiles and
 * disbursement rules beyond the Phase A reads (FINIX-7.1, task F4.5).
 */
import { z } from "zod";
import type { ActionDef } from "@/core/provider";
import { amount, currency, finixId, idempotencyId, limit, listQuery, optionalText, tags } from "../schemas";
import { CREATED, ID, col, getAction, idList, idParam, jsonObject, listAction, tagsAction } from "./builders";

const SETTLEMENT_EXAMPLE = "STcGX2vbwdw7xWUw3Lb4NN8";
const MERCHANT_EXAMPLE = "MUcKVG6tSKCH64P3XXx5cYFu";
const PI_EXAMPLE = "PIe2YvpcjvoVJ6PzoRPBK137";
const APPLICATION_EXAMPLE = "APgPDQrLD52TYvqazjHJJchM";

const money = [col("amount", "Amount"), col("currency", "Currency")];
const settlementPath = idParam("settlement_id", "Settlement", SETTLEMENT_EXAMPLE);
const linkedTo = finixId("Application or platform", APPLICATION_EXAMPLE).describe(
  `The application or platform ID whose rules to show, e.g. ${APPLICATION_EXAMPLE}`,
);
const cents = (description: string) => z.number().int().min(0).optional().describe(description);
const basisPoints = (description: string) => z.number().int().min(0).optional().describe(`${description}, in basis points (100 = 1%)`);

export const settlementWriteActions: ActionDef[] = [
  {
    id: "settlements.close",
    name: "Close a settlement",
    description: "Stop adding transfers to an open settlement so it can be paid out.",
    category: "Settlements",
    kind: "destructive",
    method: "PUT",
    path: "/settlements/{settlement_id}",
    params: { path: settlementPath },
    fixedBody: { action: "STOP_ACCRUAL" },
  },
  listAction({
    id: "settlements.entries.list",
    name: "List a settlement's entries",
    description: "The transfers and fees in one settlement.",
    category: "Settlements",
    path: "/settlements/{settlement_id}/entries",
    listKey: "settlement_entries",
    columns: [ID, col("entry_type", "Type"), col("entity_id", "Entity"), ...money, CREATED],
    pathParams: settlementPath,
  }),
  {
    id: "settlements.entries.delete",
    name: "Remove entries from a settlement",
    description: "Take entries out of an open settlement. They go into the next one.",
    category: "Settlements",
    kind: "destructive",
    method: "DELETE",
    path: "/settlements/{settlement_id}/entries",
    params: { path: settlementPath, body: z.object({ settlement_entry_ids: idList("Settlement entry", "settlement_entry_1") }) },
  },
  listAction({
    id: "settlements.fees.list",
    name: "List a settlement's fees",
    description: "Fees charged in one settlement.",
    category: "Settlements",
    path: "/settlements/{settlement_id}/fees",
    listKey: "fees",
    columns: [ID, col("fee_type", "Type"), ...money, col("linked_to", "Linked to"), CREATED],
    pathParams: settlementPath,
    query: z.object({ limit }),
    // Offset-paged (page.offset, page.count), checked on the Sandbox.
    cursor: false,
  }),
  listAction({
    id: "settlements.transfers.list",
    name: "List a settlement's transfers",
    description: "The payments and refunds in one settlement.",
    category: "Settlements",
    path: "/settlements/{settlement_id}/transfers",
    listKey: "transfers",
    columns: [ID, col("state", "State"), col("type", "Type"), ...money, CREATED],
    pathParams: settlementPath,
  }),
  {
    id: "settlements.transfers.delete",
    name: "Remove transfers from a settlement",
    description: "Take transfers out of an open settlement. They go into the next one.",
    category: "Settlements",
    kind: "destructive",
    method: "DELETE",
    path: "/settlements/{settlement_id}/transfers",
    params: { path: settlementPath, body: z.object({ transfers: idList("Transfer", "TRm7ZwBLnQjEVDPmuiFK7nz") }) },
  },
  listAction({
    id: "settlements.funding_attempts.list",
    name: "List a settlement's funding attempts",
    description: "Attempts to pay a settlement out, including failed ones.",
    category: "Settlements",
    path: "/settlements/{settlement_id}/funding_transfer_attempts",
    listKey: "funding_transfer_attempts",
    columns: [ID, col("state", "State"), ...money, col("instrument_id", "Instrument"), CREATED],
    pathParams: settlementPath,
  }),
  {
    id: "settlements.funding_attempts.create",
    name: "Retry a settlement payout",
    description: "Pay a settlement out again, e.g. after its bank account was fixed.",
    category: "Settlements",
    kind: "destructive",
    method: "POST",
    path: "/settlements/{settlement_id}/funding_transfer_attempts",
    params: {
      path: settlementPath,
      body: z.object({
        amount: amount.optional(),
        instrument_id: finixId("Payment instrument", PI_EXAMPLE).optional().describe("Bank account to pay into; defaults to the merchant's"),
      }),
    },
  },
];

export const settlementQueueActions: ActionDef[] = [
  listAction({
    id: "settlement_queue_entries.list",
    name: "List settlement queue entries",
    description: "Transfers held for a merchant whose settlement queue is manual.",
    category: "Settlements",
    path: "/settlement_queue_entries",
    listKey: "settlement_queue_entries",
    columns: [ID, col("state", "State"), col("entity_id", "Entity"), col("merchant_id", "Merchant"), col("ready_to_settle_after", "Ready after"), CREATED],
    query: listQuery({
      merchant_id: optionalText("Only this merchant's entries"),
      state: optionalText("Entry state, e.g. QUEUED or RELEASED"),
    }),
  }),
  getAction({
    id: "settlement_queue_entries.get",
    name: "Get a settlement queue entry",
    description: "Fetch one settlement queue entry by ID.",
    category: "Settlements",
    path: "/settlement_queue_entries/{settlement_queue_entry_id}",
    param: "settlement_queue_entry_id",
    label: "Settlement queue entry",
    example: "queue_entry_1",
  }),
  {
    id: "settlement_queue_entries.release",
    name: "Release settlement queue entries",
    description: "Let held transfers go into the merchant's next settlement.",
    category: "Settlements",
    kind: "destructive",
    method: "PUT",
    path: "/settlement_queue_entries",
    params: { body: z.object({ ids: idList("Settlement queue entry", "queue_entry_1") }) },
    fixedBody: { action: "RELEASE" },
  },
];

export const balanceExtraActions: ActionDef[] = [
  getAction({
    id: "balances.get",
    name: "Get a balance",
    description: "Fetch one balance by ID.",
    category: "Balances",
    path: "/balances/{balance_id}",
    param: "balance_id",
    label: "Balance",
    example: "balance_arFkdywwGfyyZefsw3z2bV",
  }),
  getAction({
    id: "balance_entries.get",
    name: "Get a balance entry",
    description: "Fetch one balance entry by ID.",
    category: "Balances",
    path: "/balance_entries/{balance_entry_id}",
    param: "balance_entry_id",
    label: "Balance entry",
    example: "balance_entry_1",
  }),
  listAction({
    id: "balance_adjustments.list",
    name: "List balance adjustments",
    description: "Top-ups and other changes made to balances.",
    category: "Balances",
    path: "/balance_adjustments",
    listKey: "balance_adjustments",
    columns: [ID, col("type", "Type"), col("state", "State"), ...money, col("description", "Description"), CREATED],
    query: listQuery(),
  }),
  {
    id: "balance_adjustments.create",
    name: "Top up a balance",
    description: "Move money from a bank account into your balance.",
    category: "Balances",
    kind: "destructive",
    method: "POST",
    path: "/balance_adjustments",
    params: {
      body: z.object({
        amount,
        currency: z.enum(["USD"]).default("USD").describe("Currency"),
        description: z.string().trim().min(1).describe("What the top-up is for"),
        instrument_id: finixId("Payment instrument", PI_EXAMPLE).describe("Bank account to take the money from"),
        processor: z.enum(["DUMMY_V1"]).default("DUMMY_V1").describe("Processor"),
        rail: z.enum(["ACH"]).default("ACH").describe("Payment rail"),
        type: z.enum(["TOP_UP"]).default("TOP_UP").describe("Adjustment type"),
        top_up_config_id: optionalText("Top-up configuration ID"),
        idempotency_id: idempotencyId,
        tags: tags.optional(),
      }),
    },
  },
];

export const feeWriteActions: ActionDef[] = [
  {
    id: "fees.create",
    name: "Charge a custom fee",
    description: "Charge a merchant a one-off fee, taken from its next settlement.",
    category: "Fees",
    kind: "destructive",
    method: "POST",
    path: "/fees",
    params: {
      body: z.object({
        merchant: finixId("Merchant", MERCHANT_EXAMPLE),
        amount,
        currency,
        display_name: optionalText("Name shown to the merchant"),
        tags: tags.optional(),
      }),
    },
    fixedBody: { fee_type: "CUSTOM", fee_subtype: "CUSTOM" },
  },
  tagsAction({
    id: "fees.update_tags",
    name: "Update a fee's tags",
    category: "Fees",
    path: "/fees/{fee_id}",
    pathParams: idParam("fee_id", "Fee", "FEpwpEHGfWtt44x4HBgJugUX"),
    noun: "fee",
  }),
  listAction({
    id: "fee_profiles.list",
    name: "List fee profiles",
    description: "Pricing that sets the fees merchants pay.",
    category: "Fees",
    path: "/fee_profiles",
    listKey: "fee_profiles",
    columns: [ID, col("fixed_fee", "Fixed fee"), col("basis_points", "Basis points"), col("ach_fixed_fee", "ACH fixed"), col("ach_basis_points", "ACH bps"), CREATED],
    query: listQuery(),
  }),
  getAction({
    id: "fee_profiles.get",
    name: "Get a fee profile",
    description: "Fetch one fee profile by ID.",
    category: "Fees",
    path: "/fee_profiles/{fee_profile_id}",
    param: "fee_profile_id",
    label: "Fee profile",
    example: "FPvCQUcnsueN3Bc3zR1qCBG8",
  }),
  {
    id: "fee_profiles.create",
    name: "Create a fee profile",
    description: "Set up pricing. The common fees have their own fields; put any of the other fee fields in More fees.",
    category: "Fees",
    kind: "write",
    method: "POST",
    path: "/fee_profiles",
    params: {
      body: z.object({
        fixed_fee: cents("Card fee per payment, in cents"),
        basis_points: basisPoints("Card fee per payment"),
        ach_fixed_fee: cents("Bank fee per payment, in cents"),
        ach_basis_points: basisPoints("Bank fee per payment"),
        dispute_fixed_fee: cents("Fee per dispute, in cents"),
        card_cross_border_basis_points: basisPoints("Extra fee on foreign cards"),
        ach_credit_return_fixed_fee: cents("Fee per returned bank credit, in cents"),
        ach_debit_return_fixed_fee: cents("Fee per returned bank debit, in cents"),
        charge_interchange: z.boolean().optional().describe("Pass card network interchange on to the merchant"),
        charge_dues_assessments: z.boolean().optional().describe("Pass card network dues and assessments on to the merchant"),
        more_fees: jsonObject('Any other fee profile fields, e.g. {"visa_basis_points": 10, "card_3d_secure_fixed_fee": 5}').optional(),
      }),
    },
    extraBodyField: "more_fees",
  },
];

export const disbursementRuleActions: ActionDef[] = [
  listAction({
    id: "disbursement_rules.list",
    name: "List disbursement rules",
    description: "Limits on how much an application or platform can pay out.",
    category: "Disbursement rules",
    path: "/disbursement_rules",
    listKey: "disbursement_rules",
    columns: [ID, col("linked_to", "Linked to"), col("linked_type", "Linked type"), CREATED],
    query: listQuery({ linked_to: linkedTo }),
  }),
  listAction({
    id: "disbursement_rules.usages.list",
    name: "List current disbursement usage",
    description: "How much of each disbursement limit has been used so far.",
    category: "Disbursement rules",
    path: "/disbursement_rules/current_usages",
    listKey: "current_usages",
    columns: [col("linked_to", "Linked to"), col("ach_velocity", "Bank usage"), col("card_velocity", "Card usage")],
    query: z.object({ limit, linked_to: linkedTo }),
  }),
];
