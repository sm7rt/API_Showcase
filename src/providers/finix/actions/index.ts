import type { ActionDef } from "@/core/provider";
import { authorizationActions, transferActions } from "./payments";

/** The Finix action catalog (FINIX-3). See specs/providers/finix/design.md §3. */
export const finixActions: ActionDef[] = [...transferActions, ...authorizationActions];
