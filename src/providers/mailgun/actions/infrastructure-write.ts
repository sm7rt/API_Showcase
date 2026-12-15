/** Changing IPs, IP pools, dynamic pools and warmup (task M2.6). */
import { z } from "zod";
import type { ActionDef } from "@/core/provider";
import { atLeastOne, domain, jsonTexts, optionalText, text } from "../schemas";
import { destroy, write } from "./builders";

const ip = text("IP address", "192.0.2.10");
const pool_id = text("Pool ID", "658041ae44842b99ee2eaa1b");
const ipList = (what: string) => jsonTexts(`${what} as a JSON list, e.g. ["192.0.2.10"]`);
const poolName = text("Dynamic pool", "dynamic_good");
const subaccount_id = text("Subaccount ID", "646d00a1b32c35364a2ad34f");

const spillover = {
  extra_dedicated_ips: z
    .object({ pool_id: z.string().min(1).nullable() })
    .describe('The IP pool for overflow mail, e.g. {"pool_id":"658041ae44842b99ee2eaa1b"}, or {"pool_id":null} to turn it off')
    .meta({ "x-widget": "json" }),
};

const replacement = z
  .object({
    ip: optionalText("Replacement IP address, or shared"),
    pool_id: optionalText("Replacement IP pool ID"),
  })
  .refine((v) => !(v.ip && v.pool_id), { error: "Fill in either ip or pool_id, not both" });

const ipOrAll = z
  .string()
  .trim()
  .min(1, { error: "IP is required" })
  .describe("An IP address; all to remove the domain's whole pool; or ip_pool to unlink its dedicated IP pool");

export const infrastructureWriteActions: ActionDef[] = [
  destroy("POST", {
    id: "ips.request_new",
    name: "Add a dedicated IP",
    description: "Add a new dedicated IP to the account. This can add to your bill.",
    category: "IPs",
    path: "/v3/ips/request/new",
  }),
  write("POST", {
    id: "ips.assign_all_domains",
    name: "Assign an IP to all domains",
    description: "Let every domain of the account send from an IP.",
    category: "IPs",
    path: "/v3/ips/{ip}/domains",
    params: { ip },
  }),
  destroy("DELETE", {
    id: "ips.remove_all_domains",
    name: "Remove an IP from all domains",
    description: "Stop every domain from sending from an IP.",
    category: "IPs",
    path: "/v3/ips/{ip}/domains",
    params: { ip },
    query: { alternative: optionalText("IP address to use instead") },
  }),
  write("POST", {
    id: "ips.set_band",
    name: "Place an IP in a band",
    description: "Put a dedicated IP in a dedicated IP band. Needs Mailgun's IP bands feature.",
    category: "IPs",
    path: "/v3/ips/{addr}/ip_band",
    params: { addr: ip },
    body: { ip_band: text("Band", "good") },
  }),
  write("PATCH", {
    id: "ips.update_subaccounts",
    name: "Update subaccount IPs",
    description: "Link dedicated IPs to subaccounts, or unlink them.",
    category: "IPs",
    path: "/v3/ips/subaccounts",
    body: z
      .object({
        subaccount_id: jsonTexts('Subaccount IDs as a JSON list, e.g. ["646d00a1b32c35364a2ad34f"]').optional(),
        all_subaccounts: z.enum(["true"]).optional().describe("Apply to every subaccount, in the background"),
        link_ip: ipList("IPs to link").optional(),
        unlink_ip: ipList("IPs to unlink").optional(),
      })
      .refine((v) => !v.subaccount_id !== !v.all_subaccounts, { error: "Fill in either subaccount_id or all_subaccounts" })
      .refine((v) => v.link_ip || v.unlink_ip, { error: "Fill in link_ip or unlink_ip" }),
  }),
  write("PATCH", {
    id: "ips.update_account_spillover",
    name: "Update the account's spillover pool",
    description: "Choose the dedicated IP pool that takes overflow mail for every domain.",
    category: "IPs",
    path: "/v3/ips/account/settings",
    body: spillover,
    as: "json",
  }),
  write("PATCH", {
    id: "ips.update_domain_spillover",
    name: "Update a domain's spillover pool",
    description: "Choose the dedicated IP pool that takes a domain's overflow mail.",
    category: "IPs",
    path: "/v3/ips/domain/{name}",
    params: { name: domain },
    body: spillover,
    as: "json",
  }),
  destroy("DELETE", {
    id: "ips.remove_from_domain",
    name: "Remove an IP from a domain",
    description: "Remove an IP, the whole IP pool, or the linked dedicated pool from a domain.",
    category: "IPs",
    path: "/v3/domains/{name}/ips/{ip}",
    params: { name: domain, ip: ipOrAll },
    query: replacement,
  }),
  destroy("DELETE", {
    id: "ips.remove_from_domain_pool",
    name: "Remove an IP from a domain (pool path)",
    description: "Does the same as Remove an IP from a domain, through Mailgun's second path.",
    category: "IPs",
    path: "/v3/domains/{name}/pool/{ip}",
    params: { name: domain, ip: ipOrAll },
    query: replacement,
  }),
  write("POST", {
    id: "ip_pools.create",
    name: "Create an IP pool",
    description: "Add a dedicated IP pool.",
    category: "IP pools",
    path: "/v3/ip_pools",
    body: { name: text("Name", "marketing"), description: text("Description", "IPs for marketing mail"), ip: ipList("IPs").optional() },
  }),
  write("PATCH", {
    id: "ip_pools.update",
    name: "Update an IP pool",
    description: "Rename a pool, or change its IPs and domains.",
    category: "IP pools",
    path: "/v3/ip_pools/{pool_id}",
    params: { pool_id },
    body: atLeastOne({
      name: optionalText("New name"),
      description: optionalText("New description"),
      add_ip: ipList("IPs to add").optional(),
      remove_ip: ipList("IPs to remove").optional(),
      link_domain: jsonTexts('IDs of domains to link, as a JSON list, e.g. ["69c42eba4fac947ac7bb3406"]').optional(),
      unlink_domain: jsonTexts("IDs of domains to unlink, as a JSON list").optional(),
    }),
  }),
  destroy("DELETE", {
    id: "ip_pools.delete",
    name: "Delete an IP pool",
    description: "Delete a dedicated IP pool. Its domains move to the replacement.",
    category: "IP pools",
    path: "/v3/ip_pools/{pool_id}",
    params: { pool_id },
    query: replacement,
  }),
  write("PUT", {
    id: "ip_pools.add_ip",
    name: "Add an IP to a pool",
    description: "Add one dedicated IP to a pool.",
    category: "IP pools",
    path: "/v3/ip_pools/{pool_id}/ips/{ip}",
    params: { pool_id, ip },
  }),
  write("POST", {
    id: "ip_pools.add_ips",
    name: "Add several IPs to a pool",
    description: "Add dedicated IPs to a pool.",
    category: "IP pools",
    path: "/v3/ip_pools/{pool_id}/ips.json",
    params: { pool_id },
    body: { ips: ipList("IPs") },
    as: "json",
  }),
  destroy("DELETE", {
    id: "ip_pools.remove_ip",
    name: "Remove an IP from a pool",
    description: "Remove one IP from a pool. Linked domains change in the background.",
    category: "IP pools",
    path: "/v3/ip_pools/{pool_id}/ips/{ip}",
    params: { pool_id, ip },
  }),
  write("PUT", {
    id: "ip_pools.delegate",
    name: "Delegate an IP pool",
    description: "Let a subaccount use a dedicated IP pool.",
    category: "IP pools",
    path: "/v3/ip_pools/{pool_id}/delegate",
    params: { pool_id },
    body: { subaccount_id },
  }),
  destroy("DELETE", {
    id: "ip_pools.revoke",
    name: "Revoke a delegated IP pool",
    description: "Stop a subaccount from using a dedicated IP pool.",
    category: "IP pools",
    path: "/v3/ip_pools/{pool_id}/delegate",
    params: { pool_id },
    body: { subaccount_id },
  }),
  write("POST", {
    id: "dynamic_pools.enroll_domain",
    name: "Enroll a domain in dynamic pools",
    description: "Let Mailgun choose a domain's IP pool by its reputation.",
    category: "Dynamic IP pools",
    path: "/v3/domains/{name}/dynamic_pools",
    params: { name: domain },
    query: { replacement_ip: text("Replacement IP", "192.0.2.10, or shared") },
  }),
  destroy("DELETE", {
    id: "dynamic_pools.remove_domain",
    name: "Remove a domain from dynamic pools",
    description: "Take a domain out of dynamic pools and give it an IP or a dedicated pool.",
    category: "Dynamic IP pools",
    path: "/v3/domains/{name}/dynamic_pools",
    params: { name: domain },
    query: z
      .object({
        replacement_ip: jsonTexts('IPs for the domain as a JSON list, e.g. ["192.0.2.10"] or ["shared"]').optional(),
        replacement_pool_id: optionalText("Dedicated IP pool for the domain"),
      })
      .refine((v) => !v.replacement_ip !== !v.replacement_pool_id, { error: "Fill in either replacement_ip or replacement_pool_id" }),
  }),
  destroy("POST", {
    id: "dynamic_pools.enroll_all",
    name: "Enroll all domains in dynamic pools",
    description: "Move every domain of the account to dynamic pools, in the background.",
    category: "Dynamic IP pools",
    path: "/v3/domains/all/dynamic_pools/enroll",
    query: { include_subaccounts: z.boolean().default(false).describe("Also enroll domains of subaccounts") },
  }),
  destroy("POST", {
    id: "dynamic_pools.set_all",
    name: "Set the IPs of all dynamic pools",
    description: "Replace the IPs of all three dynamic pools. Each needs an IP that isn't warming up.",
    category: "Dynamic IP pools",
    path: "/v3/dynamic_pools/all",
    body: {
      good_reputation: ipList("IPs for good reputation"),
      poor_reputation: ipList("IPs for poor reputation"),
      new_senders: ipList("IPs for new senders"),
    },
  }),
  destroy("DELETE", {
    id: "dynamic_pools.delete_all",
    name: "Delete all dynamic pools",
    description: "Remove the dynamic pools. Every domain must be out of them first.",
    category: "Dynamic IP pools",
    path: "/v3/dynamic_pools/all",
  }),
  write("POST", {
    id: "dynamic_pools.add_ip",
    name: "Add an IP to a dynamic pool",
    description: "Add one dedicated IP to a dynamic pool.",
    category: "Dynamic IP pools",
    path: "/v3/dynamic_pools/{pool_name}/{ip}",
    params: { pool_name: poolName, ip },
  }),
  write("PATCH", {
    id: "dynamic_pools.update",
    name: "Update a dynamic pool's IPs",
    description: "Add and remove IPs of one dynamic pool.",
    category: "Dynamic IP pools",
    path: "/v3/dynamic_pools/{pool_name}",
    params: { pool_name: poolName },
    body: atLeastOne({ add_ip: ipList("IPs to add").optional(), remove_ip: ipList("IPs to remove").optional() }),
  }),
  write("PUT", {
    id: "dynamic_pools.override",
    name: "Override a domain's dynamic pool",
    description: "Keep a domain in one dynamic pool, whatever its health checks say.",
    category: "Dynamic IP pools",
    path: "/v1/dynamic_pools/domains/{name}/override",
    params: { name: domain },
    body: { pool: poolName },
  }),
  destroy("DELETE", {
    id: "dynamic_pools.remove_override",
    name: "Remove a dynamic pool override",
    description: "Let health checks choose the domain's pool again.",
    category: "Dynamic IP pools",
    path: "/v1/dynamic_pools/domains/{name}/override",
    params: { name: domain },
  }),
  write("POST", {
    id: "ip_warmups.create",
    name: "Start an IP warmup",
    description: "Warm up a dedicated IP by raising its volume step by step.",
    category: "IP warmup",
    path: "/v3/ip_warmups/{addr}",
    params: { addr: ip },
  }),
  destroy("DELETE", {
    id: "ip_warmups.cancel",
    name: "Cancel an IP warmup",
    description: "Stop a dedicated IP's warmup plan.",
    category: "IP warmup",
    path: "/v3/ip_warmups/{addr}",
    params: { addr: ip },
  }),
];
