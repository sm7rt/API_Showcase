/** Identities, merchants and verifications: Phase A reads (FINIX-3.1) and Phase B writes (FINIX-3.2). */
import type { ActionDef } from "@/core/provider";
import { z } from "zod";
import { limitOnly, listQuery, tags } from "../schemas";
import { CREATED, ID, col, getAction, idParam, listAction } from "./builders";

const IDENTITY_EXAMPLE = "ID6RT5wY4upY7TCff9WsKqSw";
const MERCHANT_EXAMPLE = "MUcKVG6tSKCH64P3XXx5cYFu";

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
    params: { path: idParam("merchant_id", "Merchant", MERCHANT_EXAMPLE) },
    fixedBody: {},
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
