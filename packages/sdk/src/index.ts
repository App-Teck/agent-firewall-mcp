export const PACKAGE_NAME = "@appteck/agent-firewall-sdk";

export { AgentFirewallClient } from "./AgentFirewallClient.js";
export type {
  AgentFirewallClientOptions,
  EvaluateTransactionInput,
  LedgerParams,
  X402PaymentProvider,
} from "./AgentFirewallClient.js";
export {
  AgentFirewallApiError,
  AgentFirewallError,
  AgentFirewallPaymentRequiredError,
  AgentFirewallTimeoutError,
} from "./errors.js";

// The DTOs the client's methods consume and return.
export type {
  AuditLogEntry,
  EvaluateTransactionRequest,
  EvaluationDecisionResponse,
  FirewallErrorCode,
  PaymentRequiredResponse,
  PaymentRequirements,
  PolicyConfig,
  PolicyResponse,
} from "@appteck/shared";
