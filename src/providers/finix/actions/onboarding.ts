/** Identities, merchants and verifications: Phase A reads (FINIX-3.1) and Phase B writes (FINIX-3.2). */
import type { ActionDef } from "@/core/provider";
import { z } from "zod";
import { limitOnly, listQuery, tags } from "../schemas";
import { CREATED, ID, col, getAction, idParam, jsonArray, jsonObject, listAction } from "./builders";

const IDENTITY_EXAMPLE = "ID6RT5wY4upY7TCff9WsKqSw";
const MERCHANT_EXAMPLE = "MUcKVG6tSKCH64P3XXx5cYFu";
const ONBOARDING_FORM_EXAMPLE = "obf_3ckrfh2dJdRZzZFxvAAAVW";
const COMPLIANCE_FORM_EXAMPLE = "cf_7Lb7vsEdf6cvVmLpbBbcrB";

const identityPath = idParam("identity_id", "Identity", IDENTITY_EXAMPLE);
const merchantPath = idParam("merchant_id", "Merchant", MERCHANT_EXAMPLE);
const processor = z.enum(["DUMMY_V1", "FINIX_V1"]).describe("Processor. DUMMY_V1 is Sandbox's test processor.");
const optionalSwitch = (description: string) => z.boolean().optional().describe(description);

const text = (max: number, description?: string) => {
  const schema = z.string().trim().min(1).max(max);
  return description ? schema.describe(description) : schema;
};

/** Finix's shared address; when given, everything but line2 is required (design §3 Phase B). */
const personalAddress = z
  .object({
    line1: text(35, "Street address"),
    line2: text(35, "Apartment, suite, unit").optional(),
    city: text(20),
    region: z
      .string()
      .trim()
      .regex(/^[A-Z]{2}$/, { error: "Use the 2-letter code, e.g. CA" })
      .describe("2-letter state or province code, e.g. CA"),
    postal_code: text(7),
    country: z
      .string()
      .trim()
      .regex(/^[A-Z]{3}$/, { error: "Use the 3-letter ISO code, e.g. USA" })
      .describe("3-letter ISO country code, e.g. USA or CAN"),
  })
  .describe("Optional. If you fill in any of it, the fields marked * are needed.");

/** A buyer's details. Finix accepts an empty entity for a buyer. */
const buyerEntity = z.object({
  first_name: text(20, "Up to 20 characters").optional(),
  last_name: text(20, "Up to 20 characters").optional(),
  email: z.email().max(100).describe("Email address").optional(),
  phone: z
    .string()
    .trim()
    .regex(/^\d{10,15}$/, { error: "Digits only, e.g. 14158885080" })
    .describe("Phone number, digits only, e.g. 14158885080")
    .optional(),
  personal_address: personalAddress.optional(),
});

const merchantColumns = [
  ID,
  col("merchant_name", "Name"),
  col("identity", "Identity"),
  col("onboarding_state", "Onboarding"),
  col("processing_enabled", "Processing"),
  CREATED,
];

const verificationColumns = [
  ID,
  col("state", "State"),
  col("type", "Type"),
  col("merchant", "Merchant"),
  col("processor", "Processor"),
  CREATED,
];

export const identityActions: ActionDef[] = [
  listAction({
    id: "identities.list",
    name: "List identities",
    description: "Buyers, sellers and recipients: the people and businesses on your platform.",
    category: "Identities",
    path: "/identities",
    listKey: "identities",
    columns: [
      ID,
      col("type", "Type"),
      col("entity.business_name", "Business"),
      col("entity.first_name", "First name"),
      col("entity.last_name", "Last name"),
      CREATED,
    ],
    query: listQuery(),
  }),
  getAction({
    id: "identities.get",
    name: "Get an identity",
    description: "Fetch one identity by ID.",
    category: "Identities",
    path: "/identities/{identity_id}",
    param: "identity_id",
    label: "Identity",
    example: IDENTITY_EXAMPLE,
  }),
  listAction({
    id: "identities.merchants.list",
    name: "List an identity's merchants",
    description: "Merchant accounts created for one identity.",
    category: "Identities",
    path: "/identities/{identity_id}/merchants",
    listKey: "merchants",
    columns: merchantColumns,
    pathParams: idParam("identity_id", "Identity", IDENTITY_EXAMPLE),
    query: limitOnly,
    // Offset-paged (page.offset, page.count), so no cursor pager.
    cursor: false,
  }),
  {
    id: "identities.create",
    name: "Create a buyer identity",
    description: "Create an identity for a buyer, to attach payment instruments to. Every detail is optional.",
    category: "Identities",
    kind: "write",
    method: "POST",
    path: "/identities",
    params: { body: z.object({ entity: buyerEntity, tags: tags.optional() }) },
  },
  {
    id: "identities.update",
    name: "Update an identity",
    description: "Change an identity's details or tags. An onboarded merchant's identity must be verified again afterwards.",
    category: "Identities",
    kind: "write",
    method: "PUT",
    path: "/identities/{identity_id}",
    params: {
      path: idParam("identity_id", "Identity", IDENTITY_EXAMPLE),
      body: z
        .object({ entity: buyerEntity.optional(), tags: tags.optional() })
        .refine((b) => b.entity !== undefined || b.tags !== undefined, { error: "Change the details or the tags" }),
    },
  },
  {
    id: "identities.create_full",
    name: "Create a seller, recipient or sender identity",
    description:
      "Create any kind of identity, with the full entity and underwriting data as JSON. Sellers need additional_underwriting_data.",
    category: "Identities",
    kind: "write",
    method: "POST",
    path: "/identities",
    params: {
      body: z.object({
        type: z.enum(["BUSINESS", "PERSONAL"]).optional().describe("Business or person"),
        identity_roles: jsonArray('Roles as a JSON list, e.g. ["SELLER"] or ["RECIPIENT", "SENDER"]', z.string()).optional(),
        entity: jsonObject(
          'The identity\'s details, e.g. {"business_name": "Petes Pizza", "business_type": "LIMITED_LIABILITY_COMPANY", "email": "pete@example.com", ...}',
        ),
        additional_underwriting_data: jsonObject(
          'Underwriting details for sellers, e.g. {"annual_ach_volume": 200000, "average_card_transfer_amount": 200, ...}',
        ).optional(),
        tags: tags.optional(),
      }),
    },
  },
  listAction({
    id: "identities.associated.list",
    name: "List associated identities",
    description: "Owners and other people linked to a business identity.",
    category: "Identities",
    path: "/identities/{identity_id}/associated_identities",
    listKey: "identities",
    columns: [ID, col("entity.first_name", "First name"), col("entity.last_name", "Last name"), col("entity.ownership_percentage", "Ownership %"), CREATED],
    pathParams: identityPath,
  }),
  {
    id: "identities.associated.create",
    name: "Add an associated identity",
    description: "Link a beneficial owner or principal to a business identity.",
    category: "Identities",
    kind: "write",
    method: "POST",
    path: "/identities/{identity_id}/associated_identities",
    params: {
      path: identityPath,
      body: z.object({
        entity: jsonObject(
          'The person\'s details, e.g. {"first_name": "Jo", "last_name": "Smith", "title": "CFO", "ownership_percentage": 25, "principal_percentage_ownership": 25, ...}',
        ),
      }),
    },
  },
  {
    id: "identities.verify",
    name: "Verify an identity",
    description: "Ask Finix to verify the identity's details.",
    category: "Identities",
    kind: "write",
    method: "POST",
    path: "/identities/{identity_id}/verifications",
    params: { path: identityPath },
    fixedBody: {},
  },
];

export const merchantActions: ActionDef[] = [
  listAction({
    id: "merchants.list",
    name: "List merchants",
    description: "Seller accounts that can process payments.",
    category: "Merchants",
    path: "/merchants",
    listKey: "merchants",
    columns: merchantColumns,
    query: listQuery(),
  }),
  getAction({
    id: "merchants.get",
    name: "Get a merchant",
    description: "Fetch one merchant by ID.",
    category: "Merchants",
    path: "/merchants/{merchant_id}",
    param: "merchant_id",
    label: "Merchant",
    example: MERCHANT_EXAMPLE,
  }),
  listAction({
    id: "merchants.verifications.list",
    name: "List a merchant's verifications",
    description: "Underwriting checks run for one merchant.",
    category: "Merchants",
    path: "/merchants/{merchant_id}/verifications",
    listKey: "verifications",
    columns: verificationColumns,
    pathParams: idParam("merchant_id", "Merchant", MERCHANT_EXAMPLE),
  }),
  {
    id: "merchants.verify",
    name: "Re-run merchant verification",
    description: "Ask Finix to verify the merchant again, e.g. after updating its identity. Starts PENDING.",
    category: "Merchants",
    kind: "write",
    method: "POST",
    path: "/merchants/{merchant_id}/verifications",
    params: { path: merchantPath },
    fixedBody: {},
  },
  {
    id: "merchants.create",
    name: "Create a merchant",
    description: "Open a merchant account for a seller identity on a processor. Finix then verifies it.",
    category: "Merchants",
    kind: "write",
    method: "POST",
    path: "/identities/{identity_id}/merchants",
    params: {
      path: identityPath,
      body: z.object({
        processor,
        default_partial_authorization_enabled: optionalSwitch("Accept partial authorizations by default"),
        loan_repayment: optionalSwitch("The merchant takes loan repayments"),
        refunds_disabled: optionalSwitch("Turn refunds off"),
        tags: tags.optional(),
      }),
    },
  },
  {
    id: "merchants.update",
    name: "Update a merchant",
    description: "Turn processing, settlement and other features on or off.",
    category: "Merchants",
    kind: "write",
    method: "PUT",
    path: "/merchants/{merchant_id}",
    params: {
      path: merchantPath,
      body: z
        .object({
          processing_enabled: optionalSwitch("Allow payments"),
          settlement_enabled: optionalSwitch("Allow settlements"),
          convenience_charges_enabled: optionalSwitch("Allow convenience charges"),
          rent_surcharges_enabled: optionalSwitch("Allow rent surcharges"),
          surcharge_fees_enabled: optionalSwitch("Allow surcharge fees"),
          level_two_level_three_data_enabled: optionalSwitch("Allow level 2 and 3 data"),
          loan_repayment: optionalSwitch("The merchant takes loan repayments"),
          default_partial_authorization_enabled: optionalSwitch("Accept partial authorizations by default"),
          disbursements_same_day_ach_pull_enabled: optionalSwitch("Allow same-day bank pulls"),
          disbursements_same_day_ach_push_enabled: optionalSwitch("Allow same-day bank payouts"),
          settlement_queue_mode: z.enum(["MANUAL", "UNSET"]).optional().describe("MANUAL holds settlements until you release them"),
          tags: tags.optional(),
        })
        .refine((b) => Object.values(b).some((v) => v !== undefined), { error: "Change at least one field" }),
    },
  },
  {
    id: "merchants.terminate",
    name: "Terminate a merchant",
    description: "Close the merchant account for good. It can't process or settle again.",
    category: "Merchants",
    kind: "destructive",
    method: "PUT",
    path: "/merchants/{merchant_id}",
    params: {
      path: merchantPath,
      body: z.object({
        termination_details: jsonObject('Why, e.g. {"reason": "MERCHANT_REQUEST", "note": "Closing the shop"}').optional(),
        tags: tags.optional(),
      }),
    },
    fixedBody: { is_terminated: true },
  },
];

export const onboardingFormActions: ActionDef[] = [
  {
    id: "onboarding_forms.create",
    name: "Create an onboarding form",
    description: "Start a hosted form a seller fills in to onboard.",
    category: "Onboarding forms",
    kind: "write",
    method: "POST",
    path: "/onboarding_forms",
    params: {
      body: z.object({
        merchant_processors: jsonArray('Processors as a JSON list, e.g. [{"processor": "DUMMY_V1"}]'),
        onboarding_data: jsonObject('What you already know, e.g. {"entity": {"business_name": "Petes Pizza"}, "max_transaction_amount": 100000}'),
        onboarding_link_details: jsonObject(
          'Where the form sends the seller, e.g. {"return_url": "https://example.com/done", "expired_session_url": "https://example.com/expired", "fee_details_url": "https://example.com/fees", "terms_of_service_url": "https://example.com/terms", "expiration_in_minutes": 30}',
        ),
        tags: tags.optional(),
      }),
    },
  },
  getAction({
    id: "onboarding_forms.get",
    name: "Get an onboarding form",
    description: "Fetch one onboarding form by ID, with its link and status.",
    category: "Onboarding forms",
    path: "/onboarding_forms/{onboarding_form_id}",
    param: "onboarding_form_id",
    label: "Onboarding form",
    example: ONBOARDING_FORM_EXAMPLE,
  }),
  {
    id: "onboarding_forms.links.create",
    name: "Create an onboarding form link",
    description: "Get a new link to the form, e.g. after the last one expired.",
    category: "Onboarding forms",
    kind: "write",
    method: "POST",
    path: "/onboarding_forms/{onboarding_form_id}/links",
    params: {
      path: idParam("onboarding_form_id", "Onboarding form", ONBOARDING_FORM_EXAMPLE),
      body: z.object({
        return_url: z.url().describe("Where the seller goes after finishing"),
        expired_session_url: z.url().describe("Where the seller goes if the link has expired"),
        fee_details_url: z.url().describe("Your page describing fees"),
        terms_of_service_url: z.url().describe("Your terms of service"),
        expiration_in_minutes: z.number().int().min(1).optional().describe("How long the link works, in minutes"),
        merchant_max_transaction_amount: z.number().int().min(1).optional().describe("Largest card payment, in cents"),
        merchant_ach_max_transaction_amount: z.number().int().min(1).optional().describe("Largest bank payment, in cents"),
      }),
    },
  },
];

export const complianceFormActions: ActionDef[] = [
  listAction({
    id: "compliance_forms.list",
    name: "List compliance forms",
    description: "PCI forms merchants must complete.",
    category: "Compliance forms",
    path: "/compliance_forms",
    listKey: "compliance_forms",
    columns: [ID, col("state", "State"), col("type", "Type"), col("linked_to", "Linked to"), col("due_at", "Due"), CREATED],
    query: listQuery({
      state: z.enum(["INCOMPLETE", "COMPLETE", "INVALID"]).optional().describe("Only forms in this state"),
    }),
  }),
  getAction({
    id: "compliance_forms.get",
    name: "Get a compliance form",
    description: "Fetch one compliance form by ID.",
    category: "Compliance forms",
    path: "/compliance_forms/{compliance_form_id}",
    param: "compliance_form_id",
    label: "Compliance form",
    example: COMPLIANCE_FORM_EXAMPLE,
  }),
  {
    id: "compliance_forms.complete",
    name: "Complete a compliance form",
    description: "Sign the PCI SAQ A form for a merchant.",
    category: "Compliance forms",
    kind: "write",
    method: "PUT",
    path: "/compliance_forms/{compliance_form_id}",
    params: {
      path: idParam("compliance_form_id", "Compliance form", COMPLIANCE_FORM_EXAMPLE),
      body: z.object({
        pci_saq_a: jsonObject(
          'The signature, e.g. {"name": "Jo Smith", "signed_at": "2026-12-14T10:00:00Z", "title": "CEO", "ip_address": "203.0.113.5", "user_agent": "Mozilla/5.0"}',
        ),
      }),
    },
  },
];

export const verificationActions: ActionDef[] = [
  listAction({
    id: "verifications.list",
    name: "List verifications",
    description: "Underwriting and payment instrument checks across your platform.",
    category: "Verifications",
    path: "/verifications",
    listKey: "verifications",
    columns: verificationColumns,
    query: listQuery(),
  }),
];
