/** Suppressions, routes, forwards, mailing lists and templates (task M1.8). */
import type { ActionDef } from "@/core/provider";
import { z } from "zod";
import { domain, limit, optionalFlag, optionalText, text } from "../schemas";
import { get } from "./builders";

const email = (label: string) => text(label, "jo@example.com");
const listAddress = text("Mailing list address", "developers@mg.example.com");
const templateName = text("Template name", "welcome");

interface SuppressionSpec {
  id: string;
  path: string;
  param: string;
  plural: string;
  one: string;
  columns: [string, string][];
}

/** The four suppression lists work the same way. */
function suppression({ id, path, param, plural, one, columns }: SuppressionSpec): ActionDef[] {
  return [
    get({
      id: `${id}.list`,
      name: `List ${plural}`,
      description: `List a domain's ${plural}.`,
      category: "Suppressions",
      path: `/v3/{domain_name}/${path}`,
      params: { domain_name: domain },
      query: { limit: limit(1000), term: optionalText("Only records that start with this text") },
      list: { at: "items", paged: true, columns },
      links: { [param]: [`${id}.get`, param] },
    }),
    get({
      id: `${id}.get`,
      name: `Look up ${one}`,
      description: `Check whether an address is in a domain's ${plural}.`,
      category: "Suppressions",
      path: `/v3/{domain_name}/${path}/{${param}}`,
      params: { domain_name: domain, [param]: param === "value" ? text("Address or domain", "jo@example.com") : email("Address") },
    }),
  ];
}

const ROUTE_COLUMNS: [string, string][] = [
  ["id", "ID"],
  ["priority", "Priority"],
  ["expression", "Expression"],
  ["actions", "Actions"],
  ["description", "Description"],
];
const LIST_COLUMNS: [string, string][] = [
  ["address", "Address"],
  ["name", "Name"],
  ["members_count", "Members"],
  ["access_level", "Access"],
  ["created_at", "Created"],
];
const MEMBER_COLUMNS: [string, string][] = [
  ["address", "Address"],
  ["name", "Name"],
  ["subscribed", "Subscribed"],
];
const subscribed = optionalFlag("Only subscribed (yes) or unsubscribed (no) members");

interface TemplateSpec {
  id: string;
  base: string;
  noun: string;
  category: string;
  params: z.ZodRawShape;
}

/** Domain and account templates differ only in where they live. */
function templates({ id, base, noun, category, params }: TemplateSpec): ActionDef[] {
  return [
    get({
      id: `${id}.list`,
      name: `List ${noun}s`,
      description: `List the ${noun}s.`,
      category,
      path: base,
      ...(Object.keys(params).length > 0 ? { params } : {}),
      query: { limit: limit(100) },
      list: {
        at: "items",
        paged: true,
        columns: [
          ["name", "Name"],
          ["description", "Description"],
          ["createdAt", "Created"],
        ],
      },
      links: { name: [`${id}.get`, "template_name"] },
    }),
    get({
      id: `${id}.get`,
      name: `Get ${/^[aeiou]/.test(noun) ? "an" : "a"} ${noun}`,
      description: "Show a template, with its active version if asked.",
      category,
      path: `${base}/{template_name}`,
      params: { ...params, template_name: templateName },
      query: { active: z.enum(["yes"]).optional().describe("Include the content of the active version") },
    }),
    get({
      id: `${id}.versions.list`,
      name: `List ${noun} versions`,
      description: "List every version of a template.",
      category,
      path: `${base}/{template_name}/versions`,
      params: { ...params, template_name: templateName },
      query: { limit: limit(100) },
      list: {
        at: "template.versions",
        paged: true,
        columns: [
          ["tag", "Version"],
          ["active", "Active"],
          ["comment", "Comment"],
          ["createdAt", "Created"],
        ],
      },
      links: { tag: [`${id}.versions.get`, "version_name"] },
    }),
    get({
      id: `${id}.versions.get`,
      name: `Get ${/^[aeiou]/.test(noun) ? "an" : "a"} ${noun} version`,
      description: "Show one version of a template with its content.",
      category,
      path: `${base}/{template_name}/versions/{version_name}`,
      params: { ...params, template_name: templateName, version_name: text("Version", "v1") },
    }),
  ];
}

export const recipientActions: ActionDef[] = [
  ...suppression({
    id: "bounces",
    path: "bounces",
    param: "address",
    plural: "bounces",
    one: "a bounce",
    columns: [
      ["address", "Address"],
      ["code", "Code"],
      ["error", "Error"],
      ["created_at", "Created"],
    ],
  }),
  ...suppression({
    id: "unsubscribes",
    path: "unsubscribes",
    param: "address",
    plural: "unsubscribes",
    one: "an unsubscribe",
    columns: [
      ["address", "Address"],
      ["tags", "Tags"],
      ["created_at", "Created"],
    ],
  }),
  ...suppression({
    id: "complaints",
    path: "complaints",
    param: "address",
    plural: "complaints",
    one: "a complaint",
    columns: [
      ["address", "Address"],
      ["created_at", "Created"],
    ],
  }),
  ...suppression({
    id: "allowlist",
    path: "whitelists",
    param: "value",
    plural: "allowlist entries",
    one: "an allowlist entry",
    columns: [
      ["value", "Value"],
      ["type", "Type"],
      ["reason", "Reason"],
      ["createdAt", "Created"],
    ],
  }),
  get({
    id: "routes.list",
    name: "List routes",
    description: "List the rules for incoming mail. Routes belong to the account, not to a domain.",
    category: "Routes and forwards",
    path: "/v3/routes",
    query: { limit: limit(1000) },
    list: { at: "items", paged: true, columns: ROUTE_COLUMNS },
    links: { id: ["routes.get", "id"] },
  }),
  get({
    id: "routes.get",
    name: "Get a route",
    description: "Show one route.",
    category: "Routes and forwards",
    path: "/v3/routes/{id}",
    params: { id: text("Route ID", "4f3bad2335335426750048c6") },
  }),
  get({
    id: "routes.match",
    name: "Find the route for an address",
    description: "Show which route handles mail to an address.",
    category: "Routes and forwards",
    path: "/v3/routes/match",
    query: { address: email("Recipient address") },
  }),
  get({
    id: "forwards.list",
    name: "List forwards",
    description: "List the forwarding rules, for the account or one domain.",
    category: "Routes and forwards",
    path: "/v3/forwards",
    query: {
      limit: limit(100),
      "domain.name": optionalText("Only rules of this domain"),
      search: optionalText("Text in the match expression or destination. Limited to one search per second"),
    },
    list: {
      at: "items",
      paged: true,
      columns: [
        ["id", "ID"],
        ["domain_name", "Domain"],
        ["match", "Match"],
        ["forward.recipients", "Forwards to"],
        ["forward.urls", "URLs"],
      ],
    },
    links: { id: ["forwards.get", "id"], domain_name: ["domains.get", "name"] },
  }),
  get({
    id: "forwards.get",
    name: "Get a forward",
    description: "Show one forwarding rule.",
    category: "Routes and forwards",
    path: "/v3/forwards/{id}",
    params: { id: text("Forward ID", "60d9431e582ecdc84b886284") },
  }),
  get({
    id: "lists.list",
    name: "List mailing lists",
    description: "List the mailing lists, or find one by address.",
    category: "Mailing lists",
    path: "/v3/lists",
    query: { limit: limit(100), address: optionalText("Only the list with this address") },
    list: { at: "items", paged: true, columns: LIST_COLUMNS },
    links: { address: ["lists.get", "list_address"] },
  }),
  get({
    id: "lists.pages",
    name: "Page through mailing lists",
    description: "List the mailing lists through Mailgun's page links. Better than List mailing lists for very long lists.",
    category: "Mailing lists",
    path: "/v3/lists/pages",
    query: { limit: limit(100) },
    list: { at: "items", paged: true, columns: LIST_COLUMNS },
    links: { address: ["lists.get", "list_address"] },
  }),
  get({
    id: "lists.get",
    name: "Get a mailing list",
    description: "Show one mailing list.",
    category: "Mailing lists",
    path: "/v3/lists/{list_address}",
    params: { list_address: listAddress },
  }),
  get({
    id: "lists.members.list",
    name: "List mailing list members",
    description: "List a mailing list's members, or find one by address.",
    category: "Mailing lists",
    path: "/v3/lists/{list_address}/members",
    params: { list_address: listAddress },
    query: { limit: limit(100), address: optionalText("Only the member with this address"), subscribed },
    list: { at: "items", paged: true, columns: MEMBER_COLUMNS },
    links: { address: ["lists.members.get", "member_address"] },
  }),
  get({
    id: "lists.members.pages",
    name: "Page through mailing list members",
    description: "List members through Mailgun's page links. Better than List mailing list members for very long lists.",
    category: "Mailing lists",
    path: "/v3/lists/{list_address}/members/pages",
    params: { list_address: listAddress },
    query: { limit: limit(100), subscribed },
    list: { at: "items", paged: true, columns: MEMBER_COLUMNS },
    links: { address: ["lists.members.get", "member_address"] },
  }),
  get({
    id: "lists.members.get",
    name: "Get a mailing list member",
    description: "Show one member of a mailing list.",
    category: "Mailing lists",
    path: "/v3/lists/{list_address}/members/{member_address}",
    params: { list_address: listAddress, member_address: email("Member address") },
  }),
  ...templates({
    id: "templates",
    base: "/v3/{domain_name}/templates",
    noun: "domain template",
    category: "Domain templates",
    params: { domain_name: domain },
  }),
  ...templates({
    id: "account_templates",
    base: "/v4/templates",
    noun: "account template",
    category: "Account templates",
    params: {},
  }),
];
