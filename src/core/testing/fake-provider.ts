/**
 * An in-memory provider for tests (unit, route and end-to-end). It is never
 * registered in the production registry.
 */
import { z } from "zod";
import { categoryForStatus, type NormalizedError } from "../errors";
import type { ActionDef, Provider, ProviderRequest, RawResponse } from "../provider";

export const FAKE_GOOD_CREDENTIALS = { apiKey: "fake-key-123", environment: "test" } as const;

const credentialsSchema = z.object({
  apiKey: z.string().min(1),
  environment: z.enum(["test", "prod"]),
});
type FakeCredentials = z.infer<typeof credentialsSchema>;

export const fakeActions: ActionDef[] = [
  {
    id: "things.list",
    name: "List things",
    description: "List every thing.",
    category: "Things",
    kind: "read",
    method: "GET",
    path: "/things",
    params: { query: z.object({ limit: z.number().int().min(1).max(100).default(20) }) },
    result: {
      listPath: "items",
      columns: [
        { key: "id", label: "ID" },
        { key: "owner", label: "Owner" },
      ],
      pagination: "cursor",
      links: [{ field: "owner", actionId: "owners.get", param: "owner_id" }],
    },
  },
  {
    id: "things.get",
    name: "Get a thing",
    description: "Fetch one thing by ID.",
    category: "Things",
    kind: "read",
    method: "GET",
    path: "/things/{thing_id}",
    params: { path: z.object({ thing_id: z.string().min(1) }) },
  },
  {
    id: "things.create",
    name: "Create a thing",
    description: "Make a new thing.",
    category: "Things",
    kind: "write",
    method: "POST",
    path: "/things",
    params: { body: z.object({ name: z.string().min(1), tags: z.record(z.string(), z.string()).optional() }) },
  },
  {
    id: "things.delete",
    name: "Delete a thing",
    description: "Delete a thing for good.",
    category: "Things",
    kind: "destructive",
    method: "DELETE",
    path: "/things/{thing_id}",
    params: { path: z.object({ thing_id: z.string().min(1) }) },
  },
  {
    id: "owners.get",
    name: "Get an owner",
    description: "Fetch one owner by ID.",
    category: "Owners",
    kind: "read",
    method: "GET",
    path: "/owners/{owner_id}",
    params: { path: z.object({ owner_id: z.string().min(1) }) },
  },
];

export interface FakeProviderOptions {
  /** Responds to a request; defaults to 200 with an empty body. */
  respond?: (req: ProviderRequest) => RawResponse | Promise<RawResponse>;
  actions?: ActionDef[];
  nextCursor?: Provider["nextCursor"];
}

export function createFakeProvider(options: FakeProviderOptions = {}): Provider<FakeCredentials> {
  const environments = [
    { id: "test", label: "Test", production: false },
    { id: "prod", label: "Production", production: true },
  ];
  return {
    id: "fake",
    name: "Fake",
    description: "A provider for tests.",
    logo: "/providers/fake.svg",
    available: true,
    credentialFields: [
      { name: "apiKey", label: "API key", type: "secret", required: true },
      {
        name: "environment",
        label: "Environment",
        type: "select",
        required: true,
        options: environments.map((e) => ({ value: e.id, label: e.label })),
      },
    ],
    credentialsSchema,
    environments,
    actions: options.actions ?? fakeActions,
    environmentOf: (creds) => environments.find((e) => e.id === creds.environment)!,
    async verify(creds) {
      if (creds.apiKey !== FAKE_GOOD_CREDENTIALS.apiKey) {
        return { ok: false, error: { category: "invalid_credentials", messages: ["Invalid API key"] } };
      }
      return { ok: true, info: { environment: creds.environment, label: "fake…123", attributes: {} } };
    },
    async send(req) {
      return options.respond ? options.respond(req) : { status: 200, headers: {}, body: {} };
    },
    normalizeError(res): NormalizedError {
      return { category: categoryForStatus(res.status), messages: [`HTTP ${res.status}`], raw: res.body };
    },
    nextCursor: options.nextCursor ?? ((res) => ({ next: (res.body as { next?: string } | null)?.next })),
    applyCursor: (req, cursor) => ({
      ...req,
      query: { ...req.query, ...(cursor.after ? { after: cursor.after } : {}) },
    }),
    secretsOf: (creds) => [creds.apiKey],
  };
}
