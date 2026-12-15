/** Changing suppressions, routes, forwards and mailing lists (task M2.4). */
import { z } from "zod";
import { fileSchema } from "@/core/files";
import type { ActionDef } from "@/core/provider";
import { atLeastOne, domain, jsonObject, jsonTexts, optionalFlag, optionalText, text } from "../schemas";
import { destroy, write } from "./builders";

const listAddress = text("Mailing list address", "developers@mg.example.com");
const memberAddress = text("Member address", "jo@example.com");
const address = text("Address", "jo@example.com");
const created_at = optionalText("When it happened, in RFC 2822 format; now when left empty");

interface SuppressionSpec {
  id: string;
  path: string;
  param: string;
  plural: string;
  one: string;
  /** What deleting does. */
  effect: string;
  csv: string;
  body: z.ZodRawShape | z.ZodObject;
}

/** The four suppression lists work the same way. */
function suppression({ id, path, param, plural, one, effect, csv, body }: SuppressionSpec): ActionDef[] {
  const category = "Suppressions";
  const base = `/v3/{domain_name}/${path}`;
  return [
    write("POST", {
      id: `${id}.add`,
      name: `Add ${one}`,
      description: `Add one record to a domain's ${plural}.`,
      category,
      path: base,
      params: { domain_name: domain },
      body,
    }),
    write("POST", {
      id: `${id}.import`,
      name: `Import ${plural}`,
      description: `Add many ${plural} from a CSV file. Runs in the background.`,
      category,
      path: `${base}/import`,
      params: { domain_name: domain },
      body: { file: fileSchema(`CSV file with the columns ${csv}`) },
    }),
    destroy("DELETE", {
      id: `${id}.delete`,
      name: `Delete ${one}`,
      description: `Remove one record. ${effect}`,
      category,
      path: `${base}/{${param}}`,
      params: { domain_name: domain, [param]: param === "value" ? text("Address or domain", "jo@example.com") : address },
    }),
    destroy("DELETE", {
      id: `${id}.clear`,
      name: `Clear all ${plural}`,
      description: `Remove every record of the domain. ${effect}`,
      category,
      path: base,
      params: { domain_name: domain },
    }),
  ];
}

const RESUMES = "Mailgun delivers to the address again.";
const routeFields = {
  expression: optionalText('Filter, e.g. match_recipient(".*@mg.example.com")'),
  action: jsonTexts('Actions as a JSON list, e.g. ["forward(\\"https://example.com/in\\")","stop()"]').optional(),
  priority: z.number().int().min(0).optional().describe("Lower numbers run first"),
  description: optionalText("Description"),
};
/** Empty text is allowed: Mailgun reads it as "clear". */
const targets = (what: string, max: number, example: string) =>
  z.array(z.string()).min(1).max(max).optional().describe(`Up to ${max} ${what} as a JSON list, e.g. ["${example}"]`).meta({ "x-widget": "json" });
const forwardTargets = {
  "forward.recipient": targets("email addresses", 5, "jo@example.com"),
  "forward.url": targets("URLs", 3, "https://example.com/in"),
  "forward.store": optionalText("URL to notify when mail arrives and is stored"),
};
const listFields = {
  name: optionalText("Name"),
  description: optionalText("Description"),
  access_level: z.enum(["readonly", "members", "everyone"]).optional().describe("Who may post to the list"),
  reply_preference: z.enum(["list", "sender"]).optional().describe("Where replies go"),
};
const memberFields = {
  name: optionalText("Name"),
  vars: jsonObject('Member variables, e.g. {"age":27}').optional(),
  subscribed: optionalFlag("Subscribed; yes when left empty on a new member"),
};
const upsert = optionalFlag("Update members that already exist, instead of failing");

export const recipientWriteActions: ActionDef[] = [
  ...suppression({
    id: "bounces",
    path: "bounces",
    param: "address",
    plural: "bounces",
    one: "a bounce",
    effect: RESUMES,
    csv: "address, code, error, created_at",
    body: { address, code: optionalText("SMTP error code; 550 when left empty"), error: optionalText("Error text"), created_at },
  }),
  ...suppression({
    id: "unsubscribes",
    path: "unsubscribes",
    param: "address",
    plural: "unsubscribes",
    one: "an unsubscribe",
    effect: RESUMES,
    csv: "address, tags, created_at",
    body: { address, tags: optionalText("Tag to unsubscribe from; every email when left empty"), created_at },
  }),
  ...suppression({
    id: "complaints",
    path: "complaints",
    param: "address",
    plural: "complaints",
    one: "a complaint",
    effect: RESUMES,
    csv: "address, created_at",
    body: { address, created_at },
  }),
  ...suppression({
    id: "allowlist",
    path: "whitelists",
    param: "value",
    plural: "allowlist entries",
    one: "an allowlist entry",
    effect: "Mailgun can suppress the address again.",
    csv: "address, domain (one of them per row)",
    body: z
      .object({ address: optionalText("Email address to allow"), domain: optionalText("Domain to allow") })
      .refine((v) => !v.address !== !v.domain, { error: "Fill in either address or domain" }),
  }),
  write("POST", {
    id: "routes.create",
    name: "Create a route",
    description: "Add a rule for incoming mail.",
    category: "Routes and forwards",
    path: "/v3/routes",
    body: {
      ...routeFields,
      expression: text("Filter", 'match_recipient(".*@mg.example.com")'),
      action: jsonTexts('Actions as a JSON list, e.g. ["forward(\\"https://example.com/in\\")","stop()"]'),
    },
    as: "form",
  }),
  write("PUT", {
    id: "routes.update",
    name: "Update a route",
    description: "Change a route. Fields left empty stay as they are.",
    category: "Routes and forwards",
    path: "/v3/routes/{id}",
    params: { id: text("Route ID", "4f3bad2335335426750048c6") },
    body: atLeastOne(routeFields),
    as: "form",
  }),
  destroy("DELETE", {
    id: "routes.delete",
    name: "Delete a route",
    description: "Remove a route from the account.",
    category: "Routes and forwards",
    path: "/v3/routes/{id}",
    params: { id: text("Route ID", "4f3bad2335335426750048c6") },
  }),
  write("POST", {
    id: "forwards.create",
    name: "Create a forward",
    description: "Forward mail for an address or pattern.",
    category: "Routes and forwards",
    path: "/v3/forwards",
    body: z
      .object({ match: text("Address or pattern", "*@mg.example.com"), ...forwardTargets })
      .refine((v) => v["forward.recipient"] || v["forward.url"] || v["forward.store"], { error: "Fill in at least one destination" }),
  }),
  write("PUT", {
    id: "forwards.update",
    name: "Update a forward",
    description: 'Change a forwarding rule. Fields left empty stay as they are; [""] clears a list.',
    category: "Routes and forwards",
    path: "/v3/forwards/{id}",
    params: { id: text("Forward ID", "60d9431e582ecdc84b886284") },
    body: atLeastOne({ match: optionalText("Address or pattern, e.g. *@mg.example.com"), ...forwardTargets }),
  }),
  destroy("DELETE", {
    id: "forwards.delete",
    name: "Delete a forward",
    description: "Remove a forwarding rule.",
    category: "Routes and forwards",
    path: "/v3/forwards/{id}",
    params: { id: text("Forward ID", "60d9431e582ecdc84b886284") },
    query: { "domain.name": optionalText("Only delete it if it belongs to this domain") },
  }),
  write("POST", {
    id: "lists.create",
    name: "Create a mailing list",
    description: "Add a mailing list.",
    category: "Mailing lists",
    path: "/v3/lists",
    body: { address: listAddress, ...listFields },
  }),
  write("PUT", {
    id: "lists.update",
    name: "Update a mailing list",
    description: "Change a mailing list. Fields left empty stay as they are.",
    category: "Mailing lists",
    path: "/v3/lists/{list_address}",
    params: { list_address: listAddress },
    body: atLeastOne({ address: optionalText("New address"), ...listFields, "list-id": optionalText("List-Id header value") }),
  }),
  destroy("DELETE", {
    id: "lists.delete",
    name: "Delete a mailing list",
    description: "Delete a mailing list with its members.",
    category: "Mailing lists",
    path: "/v3/lists/{list_address}",
    params: { list_address: listAddress },
  }),
  write("POST", {
    id: "lists.members.add",
    name: "Add a mailing list member",
    description: "Add one member to a mailing list.",
    category: "Mailing lists",
    path: "/v3/lists/{list_address}/members",
    params: { list_address: listAddress },
    body: { address: memberAddress, ...memberFields, upsert },
  }),
  write("POST", {
    id: "lists.members.add_many",
    name: "Add several mailing list members",
    description: "Add up to 1000 members. More than 100 run in the background.",
    category: "Mailing lists",
    path: "/v3/lists/{list_address}/members.json",
    params: { list_address: listAddress },
    body: {
      // Text, not a JSON field: the client would send a list as a repeated field, and Mailgun wants one JSON value.
      members: z
        .string()
        .trim()
        .regex(/^\[[\s\S]*\]$/, { error: 'Enter a JSON list, e.g. ["jo@example.com"]' })
        .describe('JSON list of addresses or members, e.g. ["jo@example.com",{"address":"al@example.com","name":"Al"}]'),
      upsert,
    },
  }),
  write("POST", {
    id: "lists.members.import",
    name: "Import mailing list members",
    description: "Add up to 1000 members from a CSV file.",
    category: "Mailing lists",
    path: "/v3/lists/{list_address}/members.csv",
    params: { list_address: listAddress },
    body: { members: fileSchema("CSV file with the members"), subscribed: optionalFlag("Add them as subscribed"), upsert },
  }),
  write("PUT", {
    id: "lists.members.update",
    name: "Update a mailing list member",
    description: "Change one member. Fields left empty stay as they are.",
    category: "Mailing lists",
    path: "/v3/lists/{list_address}/members/{member_address}",
    params: { list_address: listAddress, member_address: memberAddress },
    body: atLeastOne({ address: optionalText("New address"), ...memberFields }),
  }),
  destroy("DELETE", {
    id: "lists.members.delete",
    name: "Delete a mailing list member",
    description: "Remove one member from a mailing list.",
    category: "Mailing lists",
    path: "/v3/lists/{list_address}/members/{member_address}",
    params: { list_address: listAddress, member_address: memberAddress },
  }),
];
