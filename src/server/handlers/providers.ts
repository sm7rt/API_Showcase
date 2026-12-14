import type { CredentialField, EnvironmentDef } from "@/core/provider";
import type { ServerDeps } from "../deps";
import { json } from "../http";

export interface ProviderSummary {
  id: string;
  name: string;
  description: string;
  logo: string;
  available: boolean;
  credentialFields: CredentialField[];
  environments: EnvironmentDef[];
}

/** GET /api/providers (CORE-1.1, 1.3, 1.4). Built from the registry only. */
export function listProviders(deps: Pick<ServerDeps, "providers">): Response {
  const summaries: ProviderSummary[] = deps.providers.map((p) => ({
    id: p.id,
    name: p.name,
    description: p.description,
    logo: p.logo,
    available: p.available,
    credentialFields: p.credentialFields,
    environments: p.environments,
  }));
  return json({ providers: summaries });
}
