import type { PaymentRequiredResponse } from "@appteck/shared";

/** Base class of every error thrown by the SDK. */
export class AgentFirewallError extends Error {
  public constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "AgentFirewallError";
  }
}

/** The API answered with a status or body the SDK cannot treat as success. */
export class AgentFirewallApiError extends AgentFirewallError {
  public constructor(
    message: string,
    /** HTTP status of the response. */
    public readonly status: number,
    /** Parsed response body, when it was JSON. */
    public readonly body: unknown,
  ) {
    super(message);
    this.name = "AgentFirewallApiError";
  }
}

/**
 * The API answered HTTP 402: no valid API key or payment was presented.
 * `paymentRequired.accepts` lists what the API will accept as payment.
 */
export class AgentFirewallPaymentRequiredError extends AgentFirewallApiError {
  public constructor(public readonly paymentRequired: PaymentRequiredResponse) {
    super(`Payment required: ${paymentRequired.error}`, 402, paymentRequired);
    this.name = "AgentFirewallPaymentRequiredError";
  }
}

/** The API did not answer within `timeoutMs`. */
export class AgentFirewallTimeoutError extends AgentFirewallError {
  public constructor(public readonly timeoutMs: number) {
    super(`The firewall API did not respond within ${timeoutMs}ms`);
    this.name = "AgentFirewallTimeoutError";
  }
}
