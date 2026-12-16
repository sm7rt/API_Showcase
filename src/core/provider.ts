/**
 * The provider plugin interface (CORE-7.1, 7.2). See specs/core/design.md §3.
 *
 * A provider declares its actions as data; the core builds requests from them
 * (buildRequest) and the provider only performs the HTTP call (send).
 */
import type { FileValue } from "./files";
import type { z } from "zod";
import type { NormalizedError } from "./errors";

export type ActionKind = "read" | "write" | "destructive";
export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

/** Credentials as entered in the form. Each provider narrows this with its own schema. */
export type Credentials = Record<string, string>;

export interface CredentialField {
  /** Key in the credentials object. */
  name: string;
  label: string;
  type: "text" | "secret" | "select";
  options?: { value: string; label: string }[];
  required: boolean;
  help?: string;
}

export interface EnvironmentDef {
  /** e.g. 'sandbox' | 'live' */
  id: string;
  label: string;
  /** Production environments get the Live banner and type-to-confirm (CORE-5.6). */
  production: boolean;
}

/** Non-secret facts about a session, safe to show and to send to the browser. */
export interface SessionInfo {
  environment: string;
  /** e.g. a masked username, 'US6R…ckN' */
  label: string;
  /** e.g. { role: 'ROLE_MERCHANT' } */
  attributes: Record<string, string>;
}

export interface ActionParams {
  path?: z.ZodObject;
  query?: z.ZodObject;
  body?: z.ZodType;
}

export interface ResultColumn {
  /** Dot path into a list item, e.g. 'amount' or 'card.brand'. */
  key: string;
  label: string;
}

export interface ResultLink {
  /** Field in the result whose value is an ID, e.g. 'merchant'. */
  field: string;
  /** Action to open with that ID, e.g. 'merchants.get'. */
  actionId: string;
  /** Path parameter of that action that receives the ID, e.g. 'merchant_id', or a variable of a GraphQL action. */
  param: string;
}

export interface ActionResultHints {
  /** Where the array is in the response body, e.g. '_embedded.transfers' (CORE-6.3). */
  listPath?: string;
  columns?: ResultColumn[];
  /** CORE-6.4 */
  pagination?: "cursor";
  /** CORE-6.6 */
  links?: ResultLink[];
}

export type Availability = { ok: true } | { ok: false; reason: string };

export interface ActionDef {
  /** Unique within the provider, e.g. 'transfers.list'. */
  id: string;
  name: string;
  description: string;
  category: string;
  kind: ActionKind;
  method: HttpMethod;
  /** Path template, e.g. '/transfers/{transfer_id}'. */
  path: string;
  params: ActionParams;
  /**
   * Body fields always sent and not shown in the form, e.g. { void_me: true }.
   * Merged over the user's body by buildRequest, so the preview shows them.
   */
  fixedBody?: Record<string, unknown>;
  /**
   * A body key holding an object whose fields are merged into the body's top
   * level, for endpoints with many rarely used fields. Named fields win.
   */
  extraBodyField?: string;
  /**
   * CORE-5.9: "multipart" sends multipart/form-data; file fields use fileSchema().
   * CORE-5.11: "form" sends application/x-www-form-urlencoded.
   */
  bodyEncoding?: "json" | "multipart" | "form";
  /** CORE-5.14: the GraphQL document to send. The body schema describes its variables. */
  graphql?: string;
  /** CORE-6.8: the response is a file; the provider returns it in RawResponse.file. */
  download?: true;
  /** Body paths (dot-separated) masked to their last 4 characters in results and history (CORE-3.7). */
  sensitive?: string[];
  result?: ActionResultHints;
  /** CORE-4.4. Omit to make the action available to every session. */
  availableTo?(session: SessionInfo): Availability;
}

/** Validated action input, split by where each value goes. */
export interface ActionInput {
  path?: Record<string, unknown>;
  query?: Record<string, unknown>;
  body?: unknown;
}

export interface ProviderRequest {
  method: HttpMethod;
  /** Path with parameters filled in, e.g. '/transfers/TR123'. */
  path: string;
  query: Record<string, string | string[]>;
  body?: unknown;
  /** CORE-5.9, 5.11: how the provider sends the body; JSON when absent. */
  encoding?: "multipart" | "form";
}

export interface RawResponse {
  /** HTTP status. Network failures and timeouts throw instead. */
  status: number;
  /** Lower-cased header names. */
  headers: Record<string, string>;
  /** Parsed JSON, or null when the body is empty or not JSON. */
  body: unknown;
  /** CORE-6.8: the response bytes, for actions with `download`. */
  file?: FileValue;
  /** The provider's request ID, if it sends one (CORE-6.1). */
  requestId?: string;
}

export interface VerifyResult {
  ok: boolean;
  error?: NormalizedError;
  /** Present when ok. Non-secret facts to show. */
  info?: SessionInfo;
  /** Shown when the credentials were accepted with a caveat (e.g. FINIX-2.4). */
  warning?: string;
}

export interface Cursor {
  after?: string;
  before?: string;
}

/**
 * Methods use method syntax on purpose: it keeps Provider<FinixCredentials>
 * assignable to Provider<Credentials> in the registry.
 */
export interface Provider<C extends Credentials = Credentials> {
  /** URL-safe, e.g. 'finix'. */
  id: string;
  name: string;
  description: string;
  /** Path under /public. */
  logo: string;
  /** CORE-1.4 */
  available: boolean;
  credentialFields: CredentialField[];
  credentialsSchema: z.ZodType<C>;
  environments: EnvironmentDef[];
  actions: ActionDef[];

  environmentOf(creds: C): EnvironmentDef;
  verify(creds: C, signal: AbortSignal): Promise<VerifyResult>;
  /** Adds base URL, auth and headers, performs the call. Throws on network failure. */
  send(req: ProviderRequest, creds: C, signal: AbortSignal): Promise<RawResponse>;
  /** CORE-6.9: true when a 2xx response is really a failure, e.g. {"errors": [...]}. */
  isFailure?(res: RawResponse): boolean;
  normalizeError(res: RawResponse, session: SessionInfo): NormalizedError;
  /** CORE-6.4. `req` is the request as sent, for APIs that page by offset. */
  nextCursor?(res: RawResponse, req: ProviderRequest): { next?: string; prev?: string };
  applyCursor?(req: ProviderRequest, cursor: Cursor): ProviderRequest;
  /** Values to redact from anything that leaves the server (CORE-3.4). Read after the provider was called. */
  secretsOf(creds: C): string[];
}
