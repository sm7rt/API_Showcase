/**
 * Payment instruments beyond list/get: creating, updating and verifying them,
 * Apple Pay sessions, instrument associations and microdeposits (FINIX-7, task F4.3).
 */
import { z } from "zod";
import type { ActionDef, Availability, SessionInfo } from "@/core/provider";
import { finixId, listQuery, optionalText, tags } from "../schemas";
import { CREATED, ID, col, getAction, idParam, jsonObject, listAction } from "./builders";

const CATEGORY = "Payment instruments";
const PI_EXAMPLE = "PIe2YvpcjvoVJ6PzoRPBK137";
const IDENTITY_EXAMPLE = "ID6RT5wY4upY7TCff9WsKqSw";
const MERCHANT_EXAMPLE = "MUcKVG6tSKCH64P3XXx5cYFu";
const ASSOCIATION_EXAMPLE = "payment_instrument_association_ruAUZDdgivq9VcyGD6DjZb";
const MICRODEPOSIT_EXAMPLE = "microdeposit_ffDoBxwReo7gkBCyJYuqR3";

const piPath = idParam("payment_instrument_id", "Payment instrument", PI_EXAMPLE);
const identity = finixId("Identity", IDENTITY_EXAMPLE).describe(`The owner's identity ID, e.g. ${IDENTITY_EXAMPLE}`);
const name = z.string().trim().min(1).describe("Name on the card or account");
const address = jsonObject(
  'Billing address, e.g. {"line1": "741 Douglass St", "city": "San Mateo", "region": "CA", "postal_code": "94114", "country": "USA"}',
).optional();
const expirationMonth = z.number().int().min(1).max(12).describe("Expiry month, 1–12");
const expirationYear = z.number().int().min(2000).max(2100).describe("Expiry year, e.g. 2029");
const securityCode = z.string().trim().regex(/^\d{3,4}$/, { error: "3 or 4 digits" }).describe("Card security code (CVV)");
const cardNumber = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(/^\d{12,19}$/, { error: "12 to 19 digits" }))
  .describe("Card number. Sandbox test cards only.");
const accountType = z
  .enum(["PERSONAL_CHECKING", "PERSONAL_SAVINGS", "BUSINESS_CHECKING", "BUSINESS_SAVINGS"])
  .describe("Kind of bank account");
const validationCheck = z.boolean().optional().describe("Check the account with the bank before saving it");
const updaterEnabled = z.boolean().optional().describe("Keep the card details current through the card networks");
const networkTokens = z.boolean().optional().describe("Store a network token instead of the card number");

/** FINIX-7.4: raw card numbers never pass through this app on Live (PCI scope). */
export function sandboxOnly(session: SessionInfo): Availability {
  return session.environment === "sandbox"
    ? { ok: true }
    : {
        ok: false,
        reason:
          "Raw card numbers are only accepted on Sandbox. On Live, tokenize the card with Finix.js and use Create a payment instrument from a token.",
      };
}

function create(
  spec: Pick<ActionDef, "id" | "name" | "description"> & {
    body: z.ZodObject;
    type?: string;
    fixed?: Record<string, unknown>;
    sensitive?: string[];
    sandboxOnly?: true;
  },
): ActionDef {
  return {
    id: spec.id,
    name: spec.name,
    description: spec.description,
    category: CATEGORY,
    kind: "write",
    method: "POST",
    path: "/payment_instruments",
    params: { body: spec.body },
    ...(spec.type || spec.fixed ? { fixedBody: { ...(spec.type ? { type: spec.type } : {}), ...spec.fixed } } : {}),
    ...(spec.sensitive ? { sensitive: spec.sensitive } : {}),
    ...(spec.sandboxOnly ? { availableTo: sandboxOnly } : {}),
  };
}

export const instrumentWriteActions: ActionDef[] = [
  create({
    id: "payment_instruments.create_card",
    name: "Create a card from its number",
    description: "Save a card for an identity from the full card number. Sandbox only: on Live, use a token.",
    type: "PAYMENT_CARD",
    sensitive: ["number", "security_code"],
    sandboxOnly: true,
    body: z.object({
      identity,
      name,
      number: cardNumber,
      expiration_month: expirationMonth,
      expiration_year: expirationYear,
      security_code: securityCode.optional(),
      address,
      account_updater_enabled: updaterEnabled,
      network_token_enabled: networkTokens,
      tags: tags.optional(),
    }),
  }),
  create({
    id: "payment_instruments.create_from_token",
    name: "Create a payment instrument from a token",
    description: "Save a card or bank account that Finix.js tokenized in the buyer's browser.",
    type: "TOKEN",
    body: z.object({
      identity,
      token: z.string().trim().min(1).describe("Token ID from Finix.js, e.g. TKghUufLdh4QQ96CBi928HP3"),
      name: name.optional(),
      account_updater_enabled: updaterEnabled,
      network_token_enabled: networkTokens,
      attempt_bank_account_validation_check: validationCheck,
      tags: tags.optional(),
    }),
  }),
  create({
    id: "payment_instruments.create_bank_account",
    name: "Create a US bank account",
    description: "Save a US bank account for an identity.",
    type: "BANK_ACCOUNT",
    sensitive: ["account_number"],
    body: z.object({
      identity,
      account_number: z.string().trim().regex(/^\d{4,17}$/, { error: "4 to 17 digits" }).describe("Account number"),
      bank_code: z.string().trim().regex(/^\d{9}$/, { error: "9 digits" }).describe("Routing number, 9 digits"),
      account_type: accountType,
      name: name.optional(),
      attempt_bank_account_validation_check: validationCheck,
      tags: tags.optional(),
    }),
  }),
  create({
    id: "payment_instruments.create_bank_account_ca",
    name: "Create a Canadian bank account",
    description: "Save a Canadian bank account (EFT) for an identity.",
    type: "BANK_ACCOUNT",
    fixed: { country: "CAN", currency: "CAD" },
    sensitive: ["account_number"],
    body: z.object({
      identity,
      account_number: z.string().trim().regex(/^\d{4,17}$/, { error: "4 to 17 digits" }).describe("Account number"),
      institution_number: z.string().trim().regex(/^\d{3}$/, { error: "3 digits" }).describe("Institution number, 3 digits"),
      transit_number: z.string().trim().regex(/^\d{5}$/, { error: "5 digits" }).describe("Transit number, 5 digits"),
      account_type: accountType,
      name: name.optional(),
      tags: tags.optional(),
    }),
  }),
  create({
    id: "payment_instruments.create_from_plaid",
    name: "Create a bank account from Plaid",
    description: "Save a bank account the buyer linked through Plaid.",
    type: "BANK_ACCOUNT",
    fixed: { third_party: "PLAID" },
    body: z.object({
      identity,
      third_party_token: z.string().trim().min(1).describe("Plaid processor token"),
      name: name.optional(),
    }),
  }),
  create({
    id: "payment_instruments.create_wallet",
    name: "Create an Apple Pay or Google Pay instrument",
    description: "Save a wallet payment from its encrypted payment token.",
    body: z.object({
      type: z.enum(["APPLE_PAY", "GOOGLE_PAY"]).describe("Wallet"),
      identity,
      merchant_identity: finixId("Merchant identity", IDENTITY_EXAMPLE),
      third_party_token: z.string().trim().min(1).describe("The wallet's payment token, as a JSON string"),
      name: name.optional(),
      address,
      tags: tags.optional(),
    }),
  }),
  create({
    id: "payment_instruments.create_wallet_passthrough",
    name: "Create a wallet instrument from decrypted data",
    description: "Save an Apple Pay or Google Pay card you decrypted yourself. Sandbox only.",
    sensitive: ["number", "cryptogram"],
    sandboxOnly: true,
    body: z.object({
      type: z.enum(["APPLE_PAY", "GOOGLE_PAY"]).describe("Wallet"),
      identity,
      merchant_identity: finixId("Merchant identity", IDENTITY_EXAMPLE),
      number: cardNumber,
      cryptogram: z.string().trim().min(1).describe("The payment cryptogram"),
      expiration_month: expirationMonth.optional(),
      expiration_year: expirationYear.optional(),
      electronic_commerce_indicator_code: optionalText("ECI code, e.g. 05"),
      name: name.optional(),
      address,
      tags: tags.optional(),
    }),
  }),
  {
    id: "payment_instruments.update",
    name: "Update a payment instrument",
    description: "Disable it, rename it, change its expiry or address, or turn the account updater on or off.",
    category: CATEGORY,
    kind: "write",
    method: "PUT",
    path: "/payment_instruments/{payment_instrument_id}",
    params: {
      path: piPath,
      body: z
        .object({
          enabled: z.boolean().optional().describe("No to disable the instrument"),
          name: name.optional(),
          expiration_month: expirationMonth.optional(),
          expiration_year: expirationYear.optional(),
          account_updater_enabled: updaterEnabled,
          network_token_enabled: networkTokens,
          address,
          tags: tags.optional(),
        })
        .refine((b) => Object.values(b).some((v) => v !== undefined), { error: "Change at least one field" }),
    },
  },
  {
    id: "payment_instruments.verify",
    name: "Verify a card's CVV, address or name",
    description: "Ask the card network to check the CVV, the billing address or the cardholder name.",
    category: CATEGORY,
    kind: "write",
    method: "PUT",
    path: "/payment_instruments/{payment_instrument_id}",
    params: {
      path: piPath,
      body: z
        .object({
          merchant: finixId("Merchant", MERCHANT_EXAMPLE),
          security_code: securityCode.optional(),
          address,
          name_verification_details: jsonObject('Name to check, e.g. {"first_name": "John", "last_name": "Smith"}').optional(),
        })
        .refine((b) => b.security_code || b.address || b.name_verification_details, {
          error: "Give a security code, an address or name details to check",
        }),
    },
    fixedBody: { verify_payment_card: true },
    sensitive: ["security_code"],
  },
  {
    id: "payment_instruments.verify_microdeposits",
    name: "Verify a bank account with microdeposits",
    description: "Enter the code from the small deposits Finix sent to the account.",
    category: CATEGORY,
    kind: "write",
    method: "PUT",
    path: "/payment_instruments/{payment_instrument_id}",
    params: {
      path: piPath,
      body: z.object({ verification_code: z.string().trim().min(1).describe("Code from the microdeposits") }),
    },
    fixedBody: { verify_microdeposits: true },
  },
  {
    id: "payment_instruments.verify_push_to_card",
    name: "Check push-to-card eligibility",
    description: "Find out whether payouts can be pushed to this card.",
    category: CATEGORY,
    kind: "write",
    method: "POST",
    path: "/payment_instruments/{payment_instrument_id}/verifications",
    params: { path: piPath, body: z.object({ processor: z.enum(["DUMMY_V1", "FINIX_V1"]).describe("Processor") }) },
  },
  listAction({
    id: "payment_instruments.history.list",
    name: "List a payment instrument's history",
    description: "Changes to the card, e.g. from the account updater.",
    category: CATEGORY,
    path: "/payment_instruments/{payment_instrument_id}/instrument_history",
    listKey: "instrument_history_entries",
    columns: [ID, col("type", "Type"), col("payment_instrument_type", "Instrument type"), CREATED],
    pathParams: piPath,
  }),
  {
    id: "apple_pay_sessions.create",
    name: "Create an Apple Pay session",
    description: "Validate your domain with Apple Pay to show the Apple Pay button.",
    category: CATEGORY,
    kind: "write",
    method: "POST",
    path: "/apple_pay_sessions",
    params: {
      body: z.object({
        merchant_identity: finixId("Merchant identity", IDENTITY_EXAMPLE).optional(),
        domain: optionalText("Your website's domain, e.g. shop.example.com"),
        display_name: optionalText("Name shown on the Apple Pay sheet"),
        validation_url: z.url().optional().describe("The validation URL Apple Pay gave the browser"),
      }),
    },
  },
];

export const instrumentAssociationActions: ActionDef[] = [
  listAction({
    id: "payment_instrument_associations.list",
    name: "List payment instrument associations",
    description: "Links that let a merchant use a payment instrument.",
    category: CATEGORY,
    path: "/payment_instrument_associations",
    listKey: "payment_instrument_associations",
    columns: [ID, col("enabled", "Enabled"), col("payment_instrument_id", "Instrument"), col("merchant_id", "Merchant"), CREATED],
    query: listQuery({
      merchant_id: optionalText("Only this merchant's associations"),
      payment_instrument_id: optionalText("Only this instrument's associations"),
    }),
  }),
  getAction({
    id: "payment_instrument_associations.get",
    name: "Get a payment instrument association",
    description: "Fetch one association by ID.",
    category: CATEGORY,
    path: "/payment_instrument_associations/{payment_instrument_association_id}",
    param: "payment_instrument_association_id",
    label: "Association",
    example: ASSOCIATION_EXAMPLE,
  }),
  {
    id: "payment_instrument_associations.create",
    name: "Associate a payment instrument with a merchant",
    description: "Let a merchant charge or pay out to a payment instrument.",
    category: CATEGORY,
    kind: "write",
    method: "POST",
    path: "/payment_instrument_associations",
    params: {
      body: z.object({
        merchant_id: finixId("Merchant", MERCHANT_EXAMPLE),
        payment_instrument_id: finixId("Payment instrument", PI_EXAMPLE),
        tags: tags.optional(),
      }),
    },
  },
  {
    id: "payment_instrument_associations.update",
    name: "Update a payment instrument association",
    description: "Disable an association or change its tags.",
    category: CATEGORY,
    kind: "write",
    method: "PUT",
    path: "/payment_instrument_associations/{payment_instrument_association_id}",
    params: {
      path: idParam("payment_instrument_association_id", "Association", ASSOCIATION_EXAMPLE),
      body: z
        .object({ enabled: z.boolean().optional().describe("No to disable"), tags: tags.optional() })
        .refine((b) => b.enabled !== undefined || b.tags !== undefined, { error: "Change at least one field" }),
    },
  },
];

export const microdepositActions: ActionDef[] = [
  listAction({
    id: "microdeposits.list",
    name: "List microdeposits",
    description: "Small deposits sent to verify bank accounts.",
    category: CATEGORY,
    path: "/microdeposits",
    listKey: "microdeposits",
    columns: [ID, col("state", "State"), col("rail", "Rail"), col("instrument", "Instrument"), col("verification_attempts_remaining", "Attempts left"), CREATED],
    query: listQuery({ payment_instrument_id: optionalText("Only this instrument's microdeposits") }),
  }),
  getAction({
    id: "microdeposits.get",
    name: "Get a microdeposit",
    description: "Fetch one microdeposit by ID.",
    category: CATEGORY,
    path: "/microdeposits/{microdeposit_id}",
    param: "microdeposit_id",
    label: "Microdeposit",
    example: MICRODEPOSIT_EXAMPLE,
  }),
];
