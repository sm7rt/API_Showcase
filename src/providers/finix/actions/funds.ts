/** Payment instruments, settlements and disputes: Phase A reads (FINIX-3.1) and dispute acceptance (FINIX-3.2). */
import { z } from "zod";
import type { ActionDef } from "@/core/provider";
import { finixId, listQuery, optionalText } from "../schemas";
import { CREATED, ID, col, getAction, idParam, listAction } from "./builders";

const SETTLEMENT_EXAMPLE = "STcGX2vbwdw7xWUw3Lb4NN8";
const DISPUTE_EXAMPLE = "DIu3CDvj1AFBvtzDEt1uhvA";

export const paymentInstrumentActions: ActionDef[] = [
  listAction({
    id: "payment_instruments.list",
    name: "List payment instruments",
    description: "Cards and bank accounts stored for identities.",
    category: "Payment instruments",
    path: "/payment_instruments",
    listKey: "payment_instruments",
    columns: [
      ID,
      col("type", "Type"),
      col("brand", "Brand"),
      col("last_four", "Last 4"),
      col("name", "Name"),
      col("identity", "Identity"),
      CREATED,
    ],
    query: listQuery({
      owner_identity_id: finixId("Owner identity", "ID6RT5wY4upY7TCff9WsKqSw").optional(),
      type: optionalText("Instrument type, e.g. PAYMENT_CARD, BANK_ACCOUNT"),
    }),
  }),
  getAction({
    id: "payment_instruments.get",
    name: "Get a payment instrument",
    description: "Fetch one card or bank account by ID.",
    category: "Payment instruments",
    path: "/payment_instruments/{payment_instrument_id}",
    param: "payment_instrument_id",
    label: "Payment instrument",
    example: "PIiod5dwb9ah2EtfdqLYw4jy",
  }),
];

export const settlementActions: ActionDef[] = [
  listAction({
    id: "settlements.list",
    name: "List settlements",
    description: "Batches of transfers paid out to merchants.",
    category: "Settlements",
    path: "/settlements",
    listKey: "settlements",
    columns: [
      ID,
      col("status", "Status"),
      col("total_amount", "Total"),
      col("net_amount", "Net"),
      col("currency", "Currency"),
      col("merchant_id", "Merchant"),
      CREATED,
    ],
    query: listQuery({ status: optionalText("Settlement status, e.g. PENDING, APPROVED, AWAITING_APPROVAL") }),
  }),
  getAction({
    id: "settlements.get",
    name: "Get a settlement",
    description: "Fetch one settlement by ID.",
    category: "Settlements",
    path: "/settlements/{settlement_id}",
    param: "settlement_id",
    label: "Settlement",
    example: SETTLEMENT_EXAMPLE,
  }),
  listAction({
    id: "settlements.funding_transfers.list",
    name: "List a settlement's funding transfers",
    description: "The transfers that pay a settlement out to the merchant.",
    category: "Settlements",
    path: "/settlements/{settlement_id}/funding_transfers",
    listKey: "transfers",
    columns: [ID, col("state", "State"), col("type", "Type"), col("amount", "Amount"), col("currency", "Currency"), CREATED],
    pathParams: idParam("settlement_id", "Settlement", SETTLEMENT_EXAMPLE),
  }),
];

export const disputeActions: ActionDef[] = [
  listAction({
    id: "disputes.list",
    name: "List disputes",
    description: "Chargebacks raised by cardholders.",
    category: "Disputes",
    path: "/disputes",
    listKey: "disputes",
    columns: [
      ID,
      col("state", "State"),
      col("response_state", "Response"),
      col("amount", "Amount"),
      col("reason", "Reason"),
      col("transfer", "Transfer"),
      CREATED,
    ],
    query: listQuery({
      state: z.enum(["INQUIRY", "PENDING", "WON", "LOST"]).optional().describe("Dispute state"),
      response_state: optionalText("Response state, e.g. NEEDS_RESPONSE, RESPONDED, ACCEPTED"),
    }),
  }),
  getAction({
    id: "disputes.get",
    name: "Get a dispute",
    description: "Fetch one dispute by ID.",
    category: "Disputes",
    path: "/disputes/{dispute_id}",
    param: "dispute_id",
    label: "Dispute",
    example: DISPUTE_EXAMPLE,
  }),
  {
    id: "disputes.accept",
    name: "Accept a dispute",
    description: "Accept the chargeback and give up the disputed funds. Not possible once evidence was submitted.",
    category: "Disputes",
    kind: "destructive",
    method: "POST",
    path: "/disputes/{dispute_id}/accept",
    params: {
      path: idParam("dispute_id", "Dispute", DISPUTE_EXAMPLE),
      body: z.object({ note: z.string().trim().min(1, { error: "A note is required" }).describe("Why you accept it") }),
    },
  },
];
