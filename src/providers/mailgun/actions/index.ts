import type { ActionDef } from "@/core/provider";
import { accountActions } from "./account";
import { accountWriteActions } from "./account-write";
import { domainActions } from "./domains";
import { domainWriteActions } from "./domains-write";
import { infrastructureActions } from "./infrastructure";
import { infrastructureWriteActions } from "./infrastructure-write";
import { messageWriteActions } from "./messages-write";
import { recipientActions } from "./recipients";
import { recipientWriteActions } from "./recipients-write";
import { reportingActions } from "./reporting";
import { templateWriteActions } from "./templates-write";

/** The Mailgun action catalog (MG-3). See specs/providers/mailgun/design.md §3. */
export const mailgunActions: ActionDef[] = [
  ...domainActions,
  ...reportingActions,
  ...recipientActions,
  ...infrastructureActions,
  ...accountActions,
  ...messageWriteActions,
  ...domainWriteActions,
  ...recipientWriteActions,
  ...templateWriteActions,
  ...infrastructureWriteActions,
  ...accountWriteActions,
];
