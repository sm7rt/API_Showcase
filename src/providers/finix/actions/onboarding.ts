/** Identities, merchants and verifications: Phase A read actions (FINIX-3.1). */
import type { ActionDef } from "@/core/provider";
import { limitOnly, listQuery } from "../schemas";
import { CREATED, ID, col, getAction, idParam, listAction } from "./builders";

const IDENTITY_EXAMPLE = "ID6RT5wY4upY7TCff9WsKqSw";
const MERCHANT_EXAMPLE = "MUcKVG6tSKCH64P3XXx5cYFu";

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
