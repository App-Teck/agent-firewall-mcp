import {
  EvaluateTransactionRequestSchema,
  EvaluationDecisionResponseSchema,
  LedgerResponseSchema,
  PaymentRequiredResponseSchema,
  PolicyResponseSchema,
  SavePolicyRequestSchema,
} from "@appteck/shared";
import type {
  AuditLogEntry,
  EvaluateTransactionRequest,
  EvaluationDecisionResponse,
  PaymentRequiredResponse,
  PolicyConfig,
  PolicyResponse,
} from "@appteck/shared";
import type { z } from "zod";

import {
  AgentFirewallApiError,
  AgentFirewallError,
  AgentFirewallPaymentRequiredError,
  AgentFirewallTimeoutError,
} from "./errors.js";

/**
 * Produces the value of the `X-PAYMENT` header for an HTTP 402 response:
 * a base64-encoded x402 payment payload satisfying one of `accepts`.
 */
export type X402PaymentProvider = (
  paymentRequired: PaymentRequiredResponse,
) => string | Promise<string>;

/** What a caller may pass as a transaction: `data` and `value` are optional. */
export type EvaluateTransactionInput = z.input<typeof EvaluateTransactionRequestSchema>;

export interface AgentFirewallClientOptions {
  /** Defaults to `https://api.appteck.ai`. */
  readonly baseUrl?: string;
  /** Sent as the `x-api-key` header. Omit when paying per request with x402. */
  readonly apiKey?: string;
  /** Deadline for each HTTP request. Defaults to 10000ms. */
  readonly timeoutMs?: number;
  /**
   * When set, an HTTP 402 is answered automatically: the provider is asked
   * for a payment and the request is retried once with it.
   */
  readonly x402PaymentProvider?: X402PaymentProvider;
  /** `fetch` implementation. Defaults to the global `fetch`. */
  readonly fetch?: typeof fetch;
}

export interface LedgerParams {
  readonly agentId?: string;
  /** 1 to 1000. The API defaults to 100. */
  readonly limit?: number;
}

interface HttpRequest {
  readonly method: "GET" | "POST";
  readonly path: string;
  readonly query?: Readonly<Record<string, string | undefined>>;
  readonly body?: unknown;
}

interface HttpResult {
  readonly status: number;
  /** Parsed JSON body, or `undefined` when the body was not JSON. */
  readonly body: unknown;
}

/**
 * Typed client for the Agent Firewall API.
 *
 * `evaluateAndSign` resolves for both outcomes of an evaluation — approved
 * and rejected — so always check `decision.approved`. It throws only when no
 * decision was made: bad credentials, an invalid request, a timeout, or an
 * unexpected response.
 */
export class AgentFirewallClient {
  public static readonly DEFAULT_BASE_URL = "https://api.appteck.ai";
  public static readonly DEFAULT_TIMEOUT_MS = 10_000;

  private readonly baseUrl: string;
  /** A true private field: never serialised, logged or inspected with the client. */
  readonly #apiKey: string | undefined;
  private readonly timeoutMs: number;
  private readonly paymentProvider: X402PaymentProvider | undefined;
  private readonly fetchImpl: typeof fetch;

  public constructor(options: AgentFirewallClientOptions = {}) {
    this.baseUrl = AgentFirewallClient.normaliseBaseUrl(
      options.baseUrl ?? AgentFirewallClient.DEFAULT_BASE_URL,
    );
    this.#apiKey = options.apiKey;
    this.timeoutMs = options.timeoutMs ?? AgentFirewallClient.DEFAULT_TIMEOUT_MS;
    if (!Number.isFinite(this.timeoutMs) || this.timeoutMs <= 0) {
      throw new AgentFirewallError("timeoutMs must be a positive number");
    }
    this.paymentProvider = options.x402PaymentProvider;
    // Bound lazily so a `fetch` stubbed after construction is still used.
    this.fetchImpl = options.fetch ?? ((input, init) => globalThis.fetch(input, init));
  }

  /**
   * Asks the firewall to evaluate a transaction and, if approved, sign it.
   *
   * @returns the decision. `approved: true` carries `signedPayload`;
   * `approved: false` carries `rejectionCode`, `reason` and `suggestedAction`.
   */
  public async evaluateAndSign(
    request: EvaluateTransactionInput,
  ): Promise<EvaluationDecisionResponse> {
    const body: EvaluateTransactionRequest = AgentFirewallClient.validateInput(
      EvaluateTransactionRequestSchema,
      request,
      "transaction",
    );

    const result = await this.send({ method: "POST", path: "/v1/evaluate-and-sign", body });

    const decision = EvaluationDecisionResponseSchema.safeParse(result.body);
    // An approval is only ever sent with 200, and a rejection never is.
    if (!decision.success || decision.data.approved !== (result.status === 200)) {
      throw AgentFirewallClient.unexpected(result);
    }
    return decision.data;
  }

  /** Creates the agent's policy, or replaces its active one. */
  public async upsertPolicy(
    agentId: string,
    config: PolicyConfig,
    name = "default",
  ): Promise<void> {
    const body = AgentFirewallClient.validateInput(
      SavePolicyRequestSchema,
      { agentId, name, config },
      "policy",
    );

    const result = await this.send({ method: "POST", path: "/v1/policies", body });
    if (result.status !== 201) {
      throw AgentFirewallClient.unexpected(result);
    }
  }

  /** The agent's active policy, or `null` if it has none. */
  public async getPolicy(agentId: string): Promise<PolicyResponse | null> {
    const result = await this.send({
      method: "GET",
      path: `/v1/policies/${encodeURIComponent(agentId)}`,
    });
    if (result.status === 404) {
      return null;
    }
    return AgentFirewallClient.parseOk(PolicyResponseSchema, result);
  }

  /** Audited decisions for your organization, newest first. */
  public async getLedger(params: LedgerParams = {}): Promise<AuditLogEntry[]> {
    const result = await this.send({
      method: "GET",
      path: "/v1/ledger",
      query: {
        agentId: params.agentId,
        limit: params.limit === undefined ? undefined : String(params.limit),
      },
    });
    return AgentFirewallClient.parseOk(LedgerResponseSchema, result).entries;
  }

  /** Sends a request, paying an HTTP 402 once if a payment provider is set. */
  private async send(request: HttpRequest): Promise<HttpResult> {
    const first = await this.http(request);
    if (first.status !== 402) {
      return first;
    }

    const paymentRequired = PaymentRequiredResponseSchema.safeParse(first.body);
    if (!paymentRequired.success) {
      throw AgentFirewallClient.unexpected(first);
    }
    if (this.paymentProvider === undefined) {
      throw new AgentFirewallPaymentRequiredError(paymentRequired.data);
    }

    let payment: string;
    try {
      payment = await this.paymentProvider(paymentRequired.data);
    } catch (error) {
      throw new AgentFirewallError("The x402 payment provider failed", { cause: error });
    }

    const second = await this.http(request, payment);
    if (second.status === 402) {
      const rejected = PaymentRequiredResponseSchema.safeParse(second.body);
      throw rejected.success
        ? new AgentFirewallPaymentRequiredError(rejected.data)
        : AgentFirewallClient.unexpected(second);
    }
    return second;
  }

  private async http(request: HttpRequest, payment?: string): Promise<HttpResult> {
    const url = new URL(`${this.baseUrl}${request.path}`);
    for (const [key, value] of Object.entries(request.query ?? {})) {
      if (value !== undefined) {
        url.searchParams.set(key, value);
      }
    }

    const headers: Record<string, string> = { accept: "application/json" };
    if (request.body !== undefined) {
      headers["content-type"] = "application/json";
    }
    if (this.#apiKey !== undefined) {
      headers["x-api-key"] = this.#apiKey;
    }
    if (payment !== undefined) {
      headers["x-payment"] = payment;
    }

    let response: Response;
    let text: string;
    try {
      response = await this.fetchImpl(url, {
        method: request.method,
        headers,
        ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      text = await response.text();
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === "TimeoutError" || error.name === "AbortError")
      ) {
        throw new AgentFirewallTimeoutError(this.timeoutMs);
      }
      throw new AgentFirewallError("Could not reach the firewall API", { cause: error });
    }

    let body: unknown;
    try {
      body = text === "" ? undefined : JSON.parse(text);
    } catch {
      body = undefined;
    }
    return { status: response.status, body };
  }

  private static parseOk<T extends z.ZodTypeAny>(schema: T, result: HttpResult): z.infer<T> {
    const parsed = schema.safeParse(result.body);
    if (result.status !== 200 || !parsed.success) {
      throw AgentFirewallClient.unexpected(result);
    }
    return parsed.data as z.infer<T>;
  }

  private static validateInput<T extends z.ZodTypeAny>(
    schema: T,
    input: unknown,
    label: string,
  ): z.infer<T> {
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      const problems = parsed.error.issues
        .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
        .join("; ");
      throw new AgentFirewallError(`Invalid ${label}: ${problems}`, { cause: parsed.error });
    }
    return parsed.data as z.infer<T>;
  }

  /** Builds the error for a response the SDK does not understand. */
  private static unexpected(result: HttpResult): AgentFirewallApiError {
    const body = result.body;
    const detail =
      typeof body === "object" && body !== null
        ? ((body as Record<string, unknown>)["reason"] ??
          (body as Record<string, unknown>)["message"] ??
          (body as Record<string, unknown>)["error"])
        : undefined;
    return new AgentFirewallApiError(
      typeof detail === "string"
        ? `Firewall API error (HTTP ${result.status}): ${detail}`
        : `Unexpected response from the firewall API (HTTP ${result.status})`,
      result.status,
      body,
    );
  }

  private static normaliseBaseUrl(baseUrl: string): string {
    let url: URL;
    try {
      url = new URL(baseUrl);
    } catch (error) {
      throw new AgentFirewallError("baseUrl must be a valid URL", { cause: error });
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      throw new AgentFirewallError("baseUrl must use http or https");
    }
    return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
  }
}
