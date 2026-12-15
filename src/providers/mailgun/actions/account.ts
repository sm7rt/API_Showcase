/** Account, subaccounts, keys, credentials, users and IP allowlist (task M1.10). */
import { z } from "zod";
import type { ActionDef } from "@/core/provider";
import { domain, limit, optionalFlag, optionalText, text } from "../schemas";
import { get } from "./builders";

const subaccountId = text("Subaccount ID", "646d00a1b32c35364a2ad34f");

export const accountActions: ActionDef[] = [
  get({
    id: "account.signing_key",
    name: "Get the webhook signing key",
    description: "Show the key that signs the account's webhooks. The result is a secret.",
    category: "Account",
    path: "/v5/accounts/http_signing_key",
  }),
  get({
    id: "account.sandbox_recipients",
    name: "List sandbox recipients",
    description: "List who may receive mail from the sandbox domain.",
    category: "Account",
    path: "/v5/sandbox/auth_recipients",
    list: {
      at: "recipients",
      columns: [
        ["email", "Email"],
        ["activated", "Activated"],
      ],
    },
  }),
  get({
    id: "account.sending_limit",
    name: "Get the monthly sending limit",
    description: "Show the account's custom monthly limit and use so far.",
    category: "Account",
    path: "/v5/accounts/limit/custom/monthly",
  }),
  get({
    id: "account.ip_allowlist",
    name: "List the account IP allowlist",
    description: "List the IP addresses that may use the account's API.",
    category: "Account",
    path: "/v2/ip_whitelist",
    list: {
      at: "addresses",
      columns: [
        ["ip_address", "IP address"],
        ["description", "Description"],
      ],
    },
  }),
  get({
    id: "subaccounts.list",
    name: "List subaccounts",
    description: "List the account's subaccounts.",
    category: "Subaccounts",
    path: "/v5/accounts/subaccounts",
    query: {
      limit: limit(100),
      filter: optionalText("Subaccount name"),
      sort: z.enum(["asc", "desc"]).optional().describe("Sort direction"),
      enabled: optionalFlag("Only enabled (yes) or disabled (no) subaccounts"),
      closed: optionalFlag("Include (yes) or leave out (no) closed subaccounts"),
    },
    list: {
      at: "subaccounts",
      paged: true,
      columns: [
        ["id", "ID"],
        ["name", "Name"],
        ["status", "Status"],
        ["created_at", "Created"],
      ],
    },
    links: { id: ["subaccounts.get", "subaccount_id"] },
  }),
  get({
    id: "subaccounts.get",
    name: "Get a subaccount",
    description: "Show one subaccount and its features.",
    category: "Subaccounts",
    path: "/v5/accounts/subaccounts/{subaccount_id}",
    params: { subaccount_id: subaccountId },
  }),
  get({
    id: "subaccounts.sending_limit",
    name: "Get a subaccount's monthly sending limit",
    description: "Show a subaccount's custom monthly limit and use so far.",
    category: "Subaccounts",
    path: "/v5/accounts/subaccounts/{subaccount_id}/limit/custom/monthly",
    params: { subaccount_id: subaccountId },
  }),
  get({
    id: "keys.list",
    name: "List API keys",
    description: "List the account's API keys with their roles. Never shows the keys themselves.",
    category: "Keys and credentials",
    path: "/v1/keys",
    query: {
      kind: z.enum(["domain", "user", "web"]).optional().describe("Kind of key"),
      domain_name: optionalText("Only sending keys of this domain"),
    },
    list: {
      at: "items",
      columns: [
        ["id", "ID"],
        ["description", "Description"],
        ["kind", "Kind"],
        ["role", "Role"],
        ["domain_name", "Domain"],
        ["is_disabled", "Disabled"],
        ["expires_at", "Expires"],
      ],
    },
    links: { domain_name: ["domains.get", "name"] },
  }),
  get({
    id: "credentials.list",
    name: "List SMTP credentials",
    description: "List a domain's SMTP logins, without passwords.",
    category: "Keys and credentials",
    path: "/v3/domains/{domain_name}/credentials",
    params: { domain_name: domain },
    query: { limit: limit(1000) },
    list: {
      at: "items",
      paged: true,
      columns: [
        ["login", "Login"],
        ["is_disabled", "Disabled"],
        ["created_at", "Created"],
      ],
    },
  }),
  get({
    id: "users.list",
    name: "List users",
    description: "List the people on the account. Needs an Admin key.",
    category: "Users",
    path: "/v5/users",
    query: {
      limit: limit(100),
      role: z.enum(["basic", "billing", "support", "developer", "admin"]).optional().describe("Only this role; basic means Analyst"),
    },
    list: {
      at: "users",
      paged: true,
      columns: [
        ["id", "ID"],
        ["name", "Name"],
        ["email", "Email"],
        ["role", "Role"],
        ["tfa_enabled", "Two-factor"],
        ["is_disabled", "Disabled"],
      ],
    },
    links: { id: ["users.get", "user_id"] },
  }),
  get({
    id: "users.get",
    name: "Get a user",
    description: "Show one person on the account. Needs an Admin key.",
    category: "Users",
    path: "/v5/users/{user_id}",
    params: { user_id: text("User ID", "5f5f5f5f5f5f5f5f5f5f5f5f") },
  }),
  get({
    id: "users.me",
    name: "Get my user",
    description: "Show the user this key belongs to. Mailgun refuses keys that belong to no user.",
    category: "Users",
    path: "/v5/users/me",
  }),
];
