/** Sending and deleting mail (task M2.2). */
import { z } from "zod";
import { fileSchema } from "@/core/files";
import type { ActionDef } from "@/core/provider";
import { STORAGE_HOSTS } from "../client";
import { domain, jsonObject, jsonTexts, multiline, optionalText, text } from "../schemas";
import { destroy } from "./builders";

const category = "Messages";
const to = text("To", "Jo <jo@example.com>. Separate several addresses with commas");

/** Fields both send actions share. */
const options = {
  template: optionalText("Name of a stored template to use as the content"),
  "t:variables": jsonObject('Template variables, e.g. {"name":"Jo"}').optional().meta({ title: "Template variables" }),
  "o:tag": jsonTexts('Tags as a JSON list, e.g. ["welcome"]').optional().meta({ title: "Tags" }),
  // MG-6.2
  "o:testmode": z
    .enum(["yes"])
    .optional()
    .describe("Choose yes to have Mailgun accept the email without delivering it")
    .meta({ title: "Test mode" }),
  "o:deliverytime": optionalText("Send later: a date in RFC 2822 format, e.g. Fri, 14 Aug 2026 10:00:00 +0000").meta({ title: "Delivery time" }),
  "o:tracking": z
    .enum(["yes", "no", "htmlonly"])
    .optional()
    .describe("Open and click tracking; the domain's setting when left empty")
    .meta({ title: "Tracking" }),
  extra_fields: jsonObject('Any other Mailgun field, e.g. {"h:Reply-To":"help@example.com","v:order":"42","o:require-tls":"yes"}').optional(),
};

const sendBody = z
  .object({
    from: optionalText("Sender, e.g. Acme <hello@mg.example.com>. Required unless the template sets it"),
    to,
    cc: optionalText("Copy to these addresses, separated by commas"),
    bcc: optionalText("Blind copy to these addresses, separated by commas"),
    subject: optionalText("Subject. Required unless the template sets it"),
    text: multiline("Text", "Plain text content").optional(),
    html: multiline("HTML", "HTML content").optional(),
    ...options,
    attachment: fileSchema("A file to attach, at most 10 MB").optional(),
  })
  .refine((b) => b.template || b.from, { path: ["from"], error: "From is required unless you use a template" })
  .refine((b) => b.template || b.subject, { path: ["subject"], error: "Subject is required unless you use a template" })
  .refine((b) => b.text || b.html || b.template || b.extra_fields?.["amp-html"], {
    error: "Fill in text, html or template",
  });

export const messageWriteActions: ActionDef[] = [
  destroy("POST", {
    id: "messages.send",
    name: "Send an email",
    description: "Send an email from a domain. It can't be recalled; use test mode to try it out.",
    category,
    path: "/v3/{domain_name}/messages",
    params: { domain_name: domain },
    body: sendBody,
    extraBodyField: "extra_fields",
  }),
  destroy("POST", {
    id: "messages.send_mime",
    name: "Send a MIME email",
    description: "Send a ready-made MIME message (.eml file). It can't be recalled.",
    category,
    path: "/v3/{domain_name}/messages.mime",
    params: { domain_name: domain },
    body: { to, message: fileSchema("The MIME message, e.g. an .eml file, at most 10 MB"), ...options },
    extraBodyField: "extra_fields",
  }),
  destroy("POST", {
    id: "messages.resend",
    name: "Resend a stored email",
    description: "Send a stored email again, to any address. It can't be recalled.",
    category,
    path: "/v3/domains/{domain_name}/messages/{storage_key}",
    params: {
      domain_name: domain,
      storage_key: z.string().trim().min(1, { error: "Storage key is required" }).describe("The storage.key value of one of the email's events"),
    },
    body: { to },
  }),
  destroy("DELETE", {
    id: "messages.delete_queued",
    name: "Delete scheduled and undelivered mail",
    description: "Delete everything waiting in a domain's queue on one storage host.",
    category,
    path: "/v3/{domain_name}/envelopes",
    params: { domain_name: domain },
    // MG-1.6: used as the host, not sent as a parameter.
    query: { storage_host: z.enum(STORAGE_HOSTS).describe("The host in the mail's storage.url. The request goes to this host; it isn't sent as a parameter") },
  }),
];
