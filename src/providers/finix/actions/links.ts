/** FINIX-4.4: link ID fields in results to the matching Get action (CORE-6.6). */
import type { ActionDef, ResultLink } from "@/core/provider";

/** field → [Get action, its path parameter] */
const LINKS: Record<string, [string, string]> = {
  merchant: ["merchants.get", "merchant_id"],
  merchant_id: ["merchants.get", "merchant_id"],
  merchant_identity: ["identities.get", "identity_id"],
  identity: ["identities.get", "identity_id"],
  identity_id: ["identities.get", "identity_id"],
  source: ["payment_instruments.get", "payment_instrument_id"],
  destination: ["payment_instruments.get", "payment_instrument_id"],
  payment_instrument: ["payment_instruments.get", "payment_instrument_id"],
  payment_instrument_id: ["payment_instruments.get", "payment_instrument_id"],
  transfer: ["transfers.get", "transfer_id"],
  transfer_id: ["transfers.get", "transfer_id"],
  parent_transfer_id: ["transfers.get", "transfer_id"],
  authorization: ["authorizations.get", "authorization_id"],
  authorization_id: ["authorizations.get", "authorization_id"],
  settlement: ["settlements.get", "settlement_id"],
  dispute: ["disputes.get", "dispute_id"],
};

/** Adds the standard links to every action, keeping only links whose target exists. */
export function withLinks(actions: ActionDef[]): ActionDef[] {
  const ids = new Set(actions.map((a) => a.id));
  const links: ResultLink[] = Object.entries(LINKS)
    .filter(([, [actionId]]) => ids.has(actionId))
    .map(([field, [actionId, param]]) => ({ field, actionId, param }));
  return actions.map((a) => ({ ...a, result: { ...a.result, links } }));
}
