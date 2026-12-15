/**
 * FINIX-7.1: every operation in the Finix API reference has an action.
 * operations.json is the snapshot of the reference (see its "read" date).
 */
import { describe, expect, it } from "vitest";
import operations from "../../../../specs/providers/finix/operations.json";
import { finixActions } from ".";

/** The reference names some path parameters oddly ({authorization_id_void_to}); compare shapes only. */
const key = (method: string, path: string) => `${method} ${path.replace(/\{[^}]+\}/g, "{}")}`;

/** Operations without an action yet. This list may only shrink; it is empty when Phase C is done. */
const KNOWN_GAPS: string[] = [
  "GET /balances/{}",
  "GET /balance_entries/{}",
  "GET /balance_adjustments",
  "POST /balance_adjustments",
  "GET /devices",
  "GET /devices/{}",
  "PUT /devices/{}",
  "GET /devices/{}",
  "GET /devices/{}/device_metrics",
  "GET /disbursement_rules",
  "GET /disbursement_rules/current_usages",
  "PUT /disputes/{}",
  "GET /disputes/{}/evidence",
  "POST /disputes/{}/evidence",
  "GET /disputes/{}/evidence/{}",
  "PUT /disputes/{}/evidence/{}",
  "DELETE /disputes/{}/evidence/{}",
  "GET /fee_profiles",
  "POST /fee_profiles",
  "GET /fee_profiles/{}",
  "POST /fees",
  "PUT /fees/{}",
  "GET /gateway_integrations",
  "POST /gateway_integrations",
  "GET /gateway_integrations/{}",
  "GET /identities/{}/associated_identities",
  "POST /identities/{}/associated_identities",
  "POST /identities/{}/merchants",
  "POST /identities/{}/verifications",
  "POST /merchants/{}/devices",
  "PUT /merchants/{}",
  "GET /microdeposits",
  "GET /microdeposits/{}",
  "POST /payment_instruments",
  "PUT /payment_instruments/{}",
  "GET /payment_instruments/{}/instrument_history",
  "PUT /payment_instruments/{}",
  "POST /payment_instruments/{}/verifications",
  "GET /payment_instrument_associations",
  "POST /payment_instrument_associations",
  "GET /payment_instrument_associations/{}",
  "PUT /payment_instrument_associations/{}",
  "POST /receipts",
  "GET /receipts/{}",
  "GET /receipts/{}/delivery_attempts",
  "POST /receipts/{}/delivery_attempts",
  "PUT /settlements/{}",
  "GET /settlements/{}/entries",
  "DELETE /settlements/{}/entries",
  "GET /settlements/{}/fees",
  "GET /settlements/{}/transfers",
  "DELETE /settlements/{}/transfers",
  "GET /settlements/{}/funding_transfer_attempts",
  "POST /settlements/{}/funding_transfer_attempts",
  "GET /settlement_queue_entries",
  "PUT /settlement_queue_entries",
  "GET /settlement_queue_entries/{}",
  "GET /users/{}",
  "PUT /users/{}",
  "GET /verifications/{}",
  "GET /files",
  "POST /files",
  "GET /files/{}",
  "GET /files/{}/external_links",
  "POST /files/{}/external_links",
  "POST /files/{}/upload",
  "GET /files/{}/download",
  "GET /files/{}/external_links/{}",
  "POST /apple_pay_sessions",
  "GET /disputes/{}/adjustment_transfers",
  "GET /compliance_forms/{}",
  "PUT /compliance_forms/{}",
  "GET /compliance_forms",
  "POST /onboarding_forms",
  "GET /onboarding_forms/{}",
  "POST /onboarding_forms/{}/links",
  "POST /disputes/{}/submit",
  "GET /disputes/{}/evidence/{}/download",
  "POST /subscriptions",
  "PUT /subscriptions/{}",
  "GET /subscriptions/{}/subscription_balance_entries",
  "POST /subscriptions/{}/subscription_balance_entries",
  "PUT /subscriptions/{}/subscription_balance_entries/{}",
  "POST /subscription_plans",
  "GET /subscription_plans/{}",
  "PUT /subscription_plans/{}",
];

describe("Finix API coverage", () => {
  const covered = new Set(finixActions.map((a) => key(a.method, a.path)));
  const missing = operations.operations.map((o) => key(o.method, o.path)).filter((k) => !covered.has(k));

  it("FINIX-7.1 has an action for every operation in the API reference, apart from the known gaps", () => {
    expect(missing.filter((g) => !KNOWN_GAPS.includes(g))).toEqual([]);
  });

  it("FINIX-7.1 lists no gap that now has an action (the list only shrinks)", () => {
    expect(KNOWN_GAPS.filter((g) => !missing.includes(g))).toEqual([]);
  });

  it("FINIX-7.1 has no action for an endpoint the reference doesn't list", () => {
    const known = new Set(operations.operations.map((o) => key(o.method, o.path)));
    expect(finixActions.filter((a) => !known.has(key(a.method, a.path))).map((a) => a.id)).toEqual([]);
  });
});
