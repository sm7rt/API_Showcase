import type { ActionDef } from "@/core/provider";
import { disputeExtraActions, fileActions } from "./documents";
import { withLinks } from "./links";
import {
  balanceExtraActions,
  disbursementRuleActions,
  feeWriteActions,
  settlementQueueActions,
  settlementWriteActions,
} from "./money";
import { disputeActions, paymentInstrumentActions, settlementActions } from "./funds";
import { instrumentAssociationActions, instrumentWriteActions, microdepositActions } from "./instruments";
import { complianceFormActions, identityActions, merchantActions, onboardingFormActions, verificationActions } from "./onboarding";
import { authorizationActions, threeDSecureActions, transferActions } from "./payments";
import {
  accountActions,
  deviceActions,
  gatewayIntegrationActions,
  receiptActions,
  subscriptionWriteActions,
} from "./services";
import { balanceActions, feeActions, otherActions, subscriptionActions, webhookActions } from "./platform";

/** The Finix action catalog (FINIX-3). See specs/providers/finix/design.md §3. */
export const finixActions: ActionDef[] = withLinks([
  ...transferActions,
  ...authorizationActions,
  ...threeDSecureActions,
  ...identityActions,
  ...merchantActions,
  ...verificationActions,
  ...onboardingFormActions,
  ...complianceFormActions,
  ...paymentInstrumentActions,
  ...instrumentWriteActions,
  ...instrumentAssociationActions,
  ...microdepositActions,
  ...settlementActions,
  ...settlementWriteActions,
  ...settlementQueueActions,
  ...disputeActions,
  ...disputeExtraActions,
  ...fileActions,
  ...webhookActions,
  ...feeActions,
  ...feeWriteActions,
  ...subscriptionActions,
  ...subscriptionWriteActions,
  ...balanceActions,
  ...balanceExtraActions,
  ...disbursementRuleActions,
  ...otherActions,
  ...accountActions,
  ...deviceActions,
  ...gatewayIntegrationActions,
  ...receiptActions,
]);
