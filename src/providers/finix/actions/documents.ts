/**
 * Dispute responses and evidence, files and external links (FINIX-7.1, 7.6, task F4.6).
 */
import { z } from "zod";
import { fileSchema } from "@/core/files";
import type { ActionDef } from "@/core/provider";
import { amount, finixId, listQuery, optionalText, tags } from "../schemas";
import { CREATED, ID, col, getAction, idParam, listAction, tagsAction } from "./builders";

const DISPUTE_EXAMPLE = "DIu3CDvj1AFBvtzDEt1uhvA";
const EVIDENCE_EXAMPLE = "DFwWo8JKa9GQEUsDGW8VPMaR";
const FILE_EXAMPLE = "file_2sWYqdGhb4AbBAmC5JJ7j8";
const LINK_EXAMPLE = "link_2sWZ6cf6NYYXHz84SJpLmT";

const disputePath = idParam("dispute_id", "Dispute", DISPUTE_EXAMPLE);
const evidencePath = z.object({
  dispute_id: finixId("Dispute", DISPUTE_EXAMPLE),
  evidence_id: finixId("Evidence", EVIDENCE_EXAMPLE),
});
const filePath = idParam("file_id", "File", FILE_EXAMPLE);

const evidenceColumns = [ID, col("state", "State"), col("dispute", "Dispute"), CREATED];

const FILE_TYPES = [
  "BANK_STATEMENT",
  "BANK_STATEMENT_ONE_MONTH",
  "BANK_STATEMENT_THREE_MONTHS",
  "BUSINESS_ADDRESS_DOCUMENT",
  "BUSINESS_ADDRESS_VERIFICATION",
  "BUSINESS_INCORPORATION_DOCUMENT",
  "BUSINESS_OWNERSHIP_STRUCTURE",
  "BUSINESS_REGISTRATION",
  "BUSINESS_REGISTRATION_DOCUMENT",
  "BUSINESS_TAX_EXEMPTION_STATUS_DOCUMENT",
  "BUSINESS_TAX_ID_DOCUMENT",
  "DEVICE_IDLE_IMAGE",
  "DIGITAL_SIGNATURE",
  "DRIVERS_LICENSE_BACK",
  "DRIVERS_LICENSE_FRONT",
  "ENHANCED_DUE_DILIGENCE_DOCUMENT",
  "IDENTIFICATION_CARD_BACK",
  "IDENTIFICATION_CARD_FRONT",
  "OTHER",
  "OWNER_GOVERNMENT_ISSUED_PHOTO_ID",
  "OWNER_TAX_ID_DOCUMENT",
  "PASSPORT",
  "PCI_DOCUMENT",
  "PROCESSING_STATEMENT",
  "SCREEN_RECORDING",
  "TAX_DOCUMENT",
  "VIDEO_DOCUMENT",
] as const;

export const disputeExtraActions: ActionDef[] = [
  tagsAction({
    id: "disputes.update_tags",
    name: "Update a dispute's tags",
    category: "Disputes",
    path: "/disputes/{dispute_id}",
    pathParams: disputePath,
    noun: "dispute",
  }),
  {
    id: "disputes.submit",
    name: "Submit dispute evidence",
    description: "Send the uploaded evidence to the card network. Upload it first; you can't add more afterwards.",
    category: "Disputes",
    kind: "write",
    method: "POST",
    path: "/disputes/{dispute_id}/submit",
    params: {
      path: disputePath,
      body: z.object({
        note: z.string().trim().min(1, { error: "A note is required" }).describe("Your case, in a sentence or two"),
        amount: amount.optional().describe("Amount you dispute, in cents, if not all of it"),
        refund: optionalText("For an inquiry already refunded: the refund transfer's ID"),
      }),
    },
  },
  listAction({
    id: "disputes.adjustment_transfers.list",
    name: "List a dispute's adjustment transfers",
    description: "Money moved when the dispute was opened or decided.",
    category: "Disputes",
    path: "/disputes/{dispute_id}/adjustment_transfers",
    // The reference says "transferes"; the Sandbox returns "transfers".
    listKey: "transfers",
    columns: [ID, col("type", "Type"), col("state", "State"), col("amount", "Amount"), col("currency", "Currency"), CREATED],
    pathParams: disputePath,
  }),
  listAction({
    id: "disputes.evidence.list",
    name: "List a dispute's evidence",
    description: "Files uploaded to fight a dispute.",
    category: "Disputes",
    path: "/disputes/{dispute_id}/evidence",
    // Unverified: the Sandbox had no evidence to list; the reference says "evidences".
    listKey: "evidences",
    columns: evidenceColumns,
    pathParams: disputePath,
  }),
  {
    id: "disputes.evidence.upload",
    name: "Upload dispute evidence",
    description: "Add a file (JPG, PNG, PDF or TIFF) to fight a dispute. Then submit the evidence.",
    category: "Disputes",
    kind: "write",
    method: "POST",
    path: "/disputes/{dispute_id}/evidence",
    params: { path: disputePath, body: z.object({ file: fileSchema("JPG, PNG, PDF or TIFF, at most 10 MB") }) },
    bodyEncoding: "multipart",
  },
  {
    id: "disputes.evidence.get",
    name: "Get dispute evidence",
    description: "Fetch one piece of evidence by ID.",
    category: "Disputes",
    kind: "read",
    method: "GET",
    path: "/disputes/{dispute_id}/evidence/{evidence_id}",
    params: { path: evidencePath },
  },
  tagsAction({
    id: "disputes.evidence.update_tags",
    name: "Update dispute evidence tags",
    category: "Disputes",
    path: "/disputes/{dispute_id}/evidence/{evidence_id}",
    pathParams: evidencePath,
    noun: "piece of evidence",
  }),
  {
    id: "disputes.evidence.delete",
    name: "Delete dispute evidence",
    description: "Remove a file you uploaded, before you submit the evidence.",
    category: "Disputes",
    kind: "destructive",
    method: "DELETE",
    path: "/disputes/{dispute_id}/evidence/{evidence_id}",
    params: { path: evidencePath },
  },
  {
    id: "disputes.evidence.download",
    name: "Download dispute evidence",
    description: "Get the file you uploaded.",
    category: "Disputes",
    kind: "read",
    method: "GET",
    path: "/disputes/{dispute_id}/evidence/{evidence_id}/download",
    params: { path: evidencePath },
    download: true,
  },
];

export const fileActions: ActionDef[] = [
  listAction({
    id: "files.list",
    name: "List files",
    description: "Documents uploaded for onboarding and verification.",
    category: "Files",
    path: "/files",
    listKey: "files",
    columns: [ID, col("display_name", "Name"), col("type", "Type"), col("status", "Status"), col("linked_to", "Linked to"), CREATED],
    query: listQuery(),
  }),
  getAction({
    id: "files.get",
    name: "Get a file",
    description: "Fetch one file's details by ID.",
    category: "Files",
    path: "/files/{file_id}",
    param: "file_id",
    label: "File",
    example: FILE_EXAMPLE,
  }),
  {
    id: "files.create",
    name: "Create a file",
    description: "Make a place for a document, then upload its contents with Upload a file.",
    category: "Files",
    kind: "write",
    method: "POST",
    path: "/files",
    params: {
      body: z.object({
        type: z.enum(FILE_TYPES).describe("Kind of document"),
        linked_to: finixId("Merchant or identity", "MUcKVG6tSKCH64P3XXx5cYFu").describe("The merchant or identity it belongs to"),
        display_name: optionalText("Name to show for it"),
        tags: tags.optional(),
      }),
    },
  },
  {
    id: "files.upload",
    name: "Upload a file",
    description: "Upload the document's contents (JPG, PNG or PDF) to a file you created.",
    category: "Files",
    kind: "write",
    method: "POST",
    path: "/files/{file_id}/upload",
    params: { path: filePath, body: z.object({ file: fileSchema("JPG, PNG or PDF, at most 10 MB") }) },
    bodyEncoding: "multipart",
  },
  {
    id: "files.download",
    name: "Download a file",
    description: "Get the document's contents.",
    category: "Files",
    kind: "read",
    method: "GET",
    path: "/files/{file_id}/download",
    params: {
      path: filePath,
      query: z.object({ stream: z.boolean().optional().describe("Send the file itself rather than a redirect to it") }),
    },
    download: true,
  },
  listAction({
    id: "files.external_links.list",
    name: "List a file's external links",
    description: "Temporary links for viewing, downloading or uploading a file.",
    category: "Files",
    path: "/files/{file_id}/external_links",
    listKey: "external_links",
    columns: [ID, col("type", "Type"), col("url", "URL"), col("expires_at", "Expires"), CREATED],
    pathParams: filePath,
  }),
  {
    id: "files.external_links.get",
    name: "Get an external link",
    description: "Fetch one external link by ID.",
    category: "Files",
    kind: "read",
    method: "GET",
    path: "/files/{file_id}/external_links/{external_link_id}",
    params: {
      path: z.object({ file_id: finixId("File", FILE_EXAMPLE), external_link_id: finixId("External link", LINK_EXAMPLE) }),
    },
  },
  {
    id: "files.external_links.create",
    name: "Create an external link",
    description: "Get a temporary link that lets someone without API keys view, download or upload the file.",
    category: "Files",
    kind: "write",
    method: "POST",
    path: "/files/{file_id}/external_links",
    params: {
      path: filePath,
      body: z.object({
        type: z.enum(["DOWNLOAD", "UPLOAD", "VIEW"]).describe("What the link allows"),
        duration: z.number().int().min(1).optional().describe("How long the link works, in minutes"),
        tags: tags.optional(),
      }),
    },
  },
];
