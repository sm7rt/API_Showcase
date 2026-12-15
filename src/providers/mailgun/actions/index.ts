import type { ActionDef } from "@/core/provider";
import { accountActions } from "./account";
import { domainActions } from "./domains";
import { infrastructureActions } from "./infrastructure";
import { recipientActions } from "./recipients";
import { reportingActions } from "./reporting";

/** The Mailgun action catalog (MG-3). See specs/providers/mailgun/design.md §3. */
export const mailgunActions: ActionDef[] = [
  ...domainActions,
  ...reportingActions,
  ...recipientActions,
  ...infrastructureActions,
  ...accountActions,
];
