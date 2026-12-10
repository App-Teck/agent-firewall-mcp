import type { PolicyConfig } from "@appteck/shared";
import { inspect } from "node:util";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AgentFirewallClient } from "./AgentFirewallClient.js";
import {
  AgentFirewallApiError,
  AgentFirewallError,
  AgentFirewallPaymentRequiredError,
  AgentFirewallTimeoutError,
} from "./errors.js";

const WALLET = "0x1111111111111111111111111111111111111111";
const MERCHANT = "0x2222222222222222222222222222222222222222";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const API_KEY = "afw_live_secret_key_value";

const TRANSACTION = {
  agentId: "agent-1",
  chainId: 8453,
  walletAddress: WALLET,
  to: USDC,
  tokenAddress: USDC,
  data: "0xa9059cbb",
  value: "0",
  context: "Pay invoice #42",
};

const POLICY: PolicyConfig = {
  maxTxUsd: 50,
  hourlyCapUsd: 200,
  dailyCapUsd: 1000,
  allowedDestinations: [MERCHANT],
  allowedTokens: [USDC],
  cooldownSeconds: 0,
};

const APPROVED = {
  approved: true,
  decisionId: "dec_1",
  signedPayload: "0xabcdef",
  signerAddress: WALLET,
  expiresAt: "2026-01-15T10:25:00.000Z",
  remainingHourlyCapUsd: 175,
};

const REJECTED = {
  approved: false,
  decisionId: "dec_2",
  rejectionCode: "MAX_TX_EXCEEDED",
  reason: "Transaction value 75.00 USD exceeds the per-transaction limit of 50.00 USD.",
  suggestedAction: "Reduce the amount to 50.00 USD or less.",
};

const PAYMENT_REQUIRED = {
  x402Version: 1,
  error: "Provide a valid x-api-key header or an X-PAYMENT header.",
  accepts: [
    {
      scheme: "exact",
      network: "base",
      maxAmountRequired: "10000",
      resource: "https://api.appteck.ai/v1/evaluate-and-sign",
      description: "Agent Firewall API call",
      mimeType: "application/json",
      payTo: MERCHANT,
      maxTimeoutSeconds: 60,
      asset: USDC,
      extra: { name: "USD Coin", version: "2" },
    },
  ],
};

const LEDGER_ENTRY = {
  id: "e1",
  decisionId: "dec_1",
  orgId: "org-1",
  agentId: "agent-1",
  chainId: 8453,
  walletAddress: WALLET,
  toAddress: USDC,
  amountUsd: 25,
  approved: true,
  rejectionCode: null,
  reason: null,
  riskScore: 5,
  txHash: null,
  paymentTxHash: null,
  createdAt: "2026-01-15T10:20:01.000Z",
};

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

interface Recorded {
  readonly url: URL;
  readonly method: string;
  readonly headers: Record<string, string>;
  readonly body: unknown;
}

describe("AgentFirewallClient", () => {
  let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>;

  /** Queues responses for successive `fetch` calls. */
  const respond = (...responses: (Response | Error)[]): void => {
    for (const response of responses) {
      if (response instanceof Error) {
        fetchMock.mockRejectedValueOnce(response);
      } else {
        fetchMock.mockResolvedValueOnce(response);
      }
    }
  };

  const recorded = (index = 0): Recorded => {
    const [input, init] = fetchMock.mock.calls[index] ?? [];
    return {
      url: new URL(String(input)),
      method: init?.method ?? "GET",
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined,
    };
  };

  const caught = async (operation: Promise<unknown>): Promise<unknown> =>
    operation.then(
      () => {
        throw new Error("Expected the operation to reject");
      },
      (error: unknown) => error,
    );

  beforeEach(() => {
    fetchMock = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  describe("configuration", () => {
    it("defaults to https://api.appteck.ai and a 10 second timeout", async () => {
      respond(json(200, { entries: [] }));

      await new AgentFirewallClient().getLedger();

      expect(AgentFirewallClient.DEFAULT_BASE_URL).toBe("https://api.appteck.ai");
      expect(AgentFirewallClient.DEFAULT_TIMEOUT_MS).toBe(10_000);
      expect(recorded().url.href).toBe("https://api.appteck.ai/v1/ledger");
    });

    it.each([
      ["a trailing slash", "http://localhost:3000/", "http://localhost:3000/v1/ledger"],
      ["a path prefix", "https://example.test/firewall/", "https://example.test/firewall/v1/ledger"],
    ])("accepts a base URL with %s", async (_label, baseUrl, expected) => {
      respond(json(200, { entries: [] }));

      await new AgentFirewallClient({ baseUrl }).getLedger();

      expect(recorded().url.href).toBe(expected);
    });

    it.each([
      ["not a URL", "api.appteck.ai"],
      ["not http(s)", "ftp://api.appteck.ai"],
    ])("rejects a base URL that is %s", (_label, baseUrl) => {
      expect(() => new AgentFirewallClient({ baseUrl })).toThrow(AgentFirewallError);
    });

    it.each([0, -1, Number.NaN])("rejects a timeout of %d", (timeoutMs) => {
      expect(() => new AgentFirewallClient({ timeoutMs })).toThrow("timeoutMs");
    });

    it("sends the API key as x-api-key, and no key when none is configured", async () => {
      respond(json(200, { entries: [] }), json(200, { entries: [] }));

      await new AgentFirewallClient({ apiKey: API_KEY }).getLedger();
      await new AgentFirewallClient().getLedger();

      expect(recorded(0).headers["x-api-key"]).toBe(API_KEY);
      expect(recorded(1).headers).not.toHaveProperty("x-api-key");
    });

    it("uses an injected fetch instead of the global one", async () => {
      const custom = vi.fn<typeof fetch>().mockResolvedValue(json(200, { entries: [] }));

      await new AgentFirewallClient({ fetch: custom }).getLedger();

      expect(custom).toHaveBeenCalledOnce();
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe("evaluateAndSign", () => {
    const client = (): AgentFirewallClient => new AgentFirewallClient({ apiKey: API_KEY });

    it("posts the transaction and returns an approval", async () => {
      respond(json(200, APPROVED));

      const decision = await client().evaluateAndSign(TRANSACTION);

      expect(decision).toEqual(APPROVED);
      const request = recorded();
      expect(request.method).toBe("POST");
      expect(request.url.pathname).toBe("/v1/evaluate-and-sign");
      expect(request.headers["content-type"]).toBe("application/json");
      expect(request.body).toEqual(TRANSACTION);
    });

    it("applies the request defaults for data and value", async () => {
      respond(json(200, APPROVED));
      const { data: _data, value: _value, ...minimal } = TRANSACTION;

      await client().evaluateAndSign(minimal);

      expect(recorded().body).toMatchObject({ data: "0x", value: "0" });
    });

    it.each([
      [403, REJECTED],
      [429, { ...REJECTED, rejectionCode: "CAP_EXCEEDED" }],
      [422, { ...REJECTED, rejectionCode: "SIMULATION_FAILED" }],
      [503, { ...REJECTED, rejectionCode: "SERVICE_UNAVAILABLE_FAIL_CLOSED" }],
    ])("returns a rejection sent with HTTP %d instead of throwing", async (status, body) => {
      respond(json(status, body));

      const decision = await client().evaluateAndSign(TRANSACTION);

      expect(decision).toEqual(body);
      expect(decision.approved).toBe(false);
      expect(decision.signedPayload).toBeUndefined();
    });

    it.each([
      ["a missing field", { ...TRANSACTION, to: undefined }, "to"],
      ["a malformed address", { ...TRANSACTION, walletAddress: "0x123" }, "walletAddress"],
      ["a numeric value", { ...TRANSACTION, value: 5 }, "value"],
    ])("rejects %s locally, without calling the API", async (_label, bad, field) => {
      const error = await caught(client().evaluateAndSign(bad as never));

      expect(error).toBeInstanceOf(AgentFirewallError);
      expect((error as Error).message).toContain(`Invalid transaction: ${field}`);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("throws on a 400 from the API, with status and body", async () => {
      const body = { error: "VALIDATION_FAILED", message: "The request is not valid.", issues: [] };
      respond(json(400, body));

      const error = await caught(client().evaluateAndSign(TRANSACTION));

      expect(error).toBeInstanceOf(AgentFirewallApiError);
      expect(error).toMatchObject({
        status: 400,
        body,
        message: "Firewall API error (HTTP 400): The request is not valid.",
      });
    });

    it("throws on a 503 that carries no decision", async () => {
      respond(
        json(503, {
          rejectionCode: "SERVICE_UNAVAILABLE_FAIL_CLOSED",
          reason: "API key store unavailable; the request was rejected",
          suggestedAction: "Retry.",
        }),
      );

      const error = await caught(client().evaluateAndSign(TRANSACTION));

      expect(error).toBeInstanceOf(AgentFirewallApiError);
      expect((error as AgentFirewallApiError).status).toBe(503);
      expect((error as Error).message).toContain("API key store unavailable");
    });

    it.each([
      ["an approval sent with a non-200 status", 403, APPROVED],
      ["a rejection sent with 200", 200, REJECTED],
      ["an approval that also carries a rejection code", 200, { ...APPROVED, rejectionCode: "CAP_EXCEEDED" }],
      ["a body with unknown fields", 200, { ...APPROVED, extra: true }],
      ["an empty object", 200, {}],
    ])("never treats %s as a decision", async (_label, status, body) => {
      respond(json(status, body));

      expect(await caught(client().evaluateAndSign(TRANSACTION))).toBeInstanceOf(
        AgentFirewallApiError,
      );
    });

    it("throws on a non-JSON response", async () => {
      respond(new Response("<html>502 Bad Gateway</html>", { status: 502 }));

      const error = await caught(client().evaluateAndSign(TRANSACTION));

      expect(error).toMatchObject({
        status: 502,
        body: undefined,
        message: "Unexpected response from the firewall API (HTTP 502)",
      });
    });
  });

  describe("x402 payment handling", () => {
    it("throws AgentFirewallPaymentRequiredError with the requirements when no provider is set", async () => {
      respond(json(402, PAYMENT_REQUIRED));

      const error = await caught(new AgentFirewallClient().evaluateAndSign(TRANSACTION));

      expect(error).toBeInstanceOf(AgentFirewallPaymentRequiredError);
      expect((error as AgentFirewallPaymentRequiredError).status).toBe(402);
      expect((error as AgentFirewallPaymentRequiredError).paymentRequired).toEqual(PAYMENT_REQUIRED);
      expect(fetchMock).toHaveBeenCalledOnce();
    });

    it("pays a 402 automatically and retries the same request once", async () => {
      respond(json(402, PAYMENT_REQUIRED), json(200, APPROVED));
      const provider = vi.fn().mockResolvedValue("base64-payment-payload");

      const decision = await new AgentFirewallClient({
        x402PaymentProvider: provider,
      }).evaluateAndSign(TRANSACTION);

      expect(decision).toEqual(APPROVED);
      expect(provider).toHaveBeenCalledExactlyOnceWith(PAYMENT_REQUIRED);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(recorded(0).headers).not.toHaveProperty("x-payment");
      expect(recorded(1).headers["x-payment"]).toBe("base64-payment-payload");
      expect(recorded(1).body).toEqual(recorded(0).body);
      expect(recorded(1).url.href).toBe(recorded(0).url.href);
    });

    it("accepts a synchronous provider", async () => {
      respond(json(402, PAYMENT_REQUIRED), json(200, { entries: [] }));

      const entries = await new AgentFirewallClient({
        x402PaymentProvider: () => "sync-payment",
      }).getLedger();

      expect(entries).toEqual([]);
      expect(recorded(1).headers["x-payment"]).toBe("sync-payment");
    });

    it("does not call the provider when the first request succeeds", async () => {
      respond(json(200, APPROVED));
      const provider = vi.fn();

      await new AgentFirewallClient({ apiKey: API_KEY, x402PaymentProvider: provider }).evaluateAndSign(
        TRANSACTION,
      );

      expect(provider).not.toHaveBeenCalled();
    });

    it("gives up after one paid retry instead of paying in a loop", async () => {
      const rejected = { ...PAYMENT_REQUIRED, error: "The X-PAYMENT header was rejected: expired" };
      respond(json(402, PAYMENT_REQUIRED), json(402, rejected));
      const provider = vi.fn().mockResolvedValue("payment");

      const error = await caught(
        new AgentFirewallClient({ x402PaymentProvider: provider }).evaluateAndSign(TRANSACTION),
      );

      expect(error).toBeInstanceOf(AgentFirewallPaymentRequiredError);
      expect((error as Error).message).toContain("expired");
      expect(provider).toHaveBeenCalledOnce();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    it("surfaces a provider failure without retrying", async () => {
      respond(json(402, PAYMENT_REQUIRED));
      const failure = new Error("wallet locked");

      const error = await caught(
        new AgentFirewallClient({
          x402PaymentProvider: () => Promise.reject(failure),
        }).evaluateAndSign(TRANSACTION),
      );

      expect(error).toBeInstanceOf(AgentFirewallError);
      expect((error as Error).message).toBe("The x402 payment provider failed");
      expect((error as Error).cause).toBe(failure);
      expect(fetchMock).toHaveBeenCalledOnce();
    });

    it("does not hand a malformed 402 body to the provider", async () => {
      respond(json(402, { message: "pay up" }));
      const provider = vi.fn();

      const error = await caught(
        new AgentFirewallClient({ x402PaymentProvider: provider }).evaluateAndSign(TRANSACTION),
      );

      expect(error).toBeInstanceOf(AgentFirewallApiError);
      expect(error).not.toBeInstanceOf(AgentFirewallPaymentRequiredError);
      expect(provider).not.toHaveBeenCalled();
    });
  });

  describe("upsertPolicy", () => {
    const client = (): AgentFirewallClient => new AgentFirewallClient({ apiKey: API_KEY });

    it("posts the policy and resolves with nothing", async () => {
      respond(json(201, { id: "p1", agentId: "agent-1", name: "default", config: POLICY, isActive: true, updatedAt: "2026-01-15T10:20:01.000Z" }));

      const result = await client().upsertPolicy("agent-1", POLICY);

      expect(result).toBeUndefined();
      expect(recorded().method).toBe("POST");
      expect(recorded().url.pathname).toBe("/v1/policies");
      expect(recorded().body).toEqual({ agentId: "agent-1", name: "default", config: POLICY });
    });

    it("sends a custom policy name", async () => {
      respond(json(201, {}));

      await client().upsertPolicy("agent-1", POLICY, "travel bot");

      expect(recorded().body).toMatchObject({ name: "travel bot" });
    });

    it.each([
      ["an empty agent id", "", POLICY],
      ["a negative limit", "agent-1", { ...POLICY, maxTxUsd: -1 }],
      ["a malformed allowlist address", "agent-1", { ...POLICY, allowedDestinations: ["0x1"] }],
    ])("rejects %s locally", async (_label, agentId, config) => {
      const error = await caught(client().upsertPolicy(agentId, config));

      expect(error).toBeInstanceOf(AgentFirewallError);
      expect((error as Error).message).toContain("Invalid policy");
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it.each([200, 400, 503])("throws when the API answers %d instead of 201", async (status) => {
      respond(json(status, { error: "X", message: "nope" }));

      expect(await caught(client().upsertPolicy("agent-1", POLICY))).toMatchObject({ status });
    });
  });

  describe("getPolicy", () => {
    const client = (): AgentFirewallClient => new AgentFirewallClient({ apiKey: API_KEY });
    const stored = { id: "p1", agentId: "agent/1", name: "default", config: POLICY, isActive: true, updatedAt: "2026-01-15T10:20:01.000Z" };

    it("returns the active policy, URL-encoding the agent id", async () => {
      respond(json(200, stored));

      expect(await client().getPolicy("agent/1")).toEqual(stored);
      expect(recorded().url.pathname).toBe("/v1/policies/agent%2F1");
    });

    it("returns null when the agent has no policy", async () => {
      respond(json(404, { error: "NOT_FOUND", message: "none" }));

      expect(await client().getPolicy("agent-1")).toBeNull();
    });

    it("throws on a malformed policy", async () => {
      respond(json(200, { ...stored, config: { maxTxUsd: "lots" } }));

      expect(await caught(client().getPolicy("agent-1"))).toBeInstanceOf(AgentFirewallApiError);
    });
  });

  describe("getLedger", () => {
    const client = (): AgentFirewallClient => new AgentFirewallClient({ apiKey: API_KEY });

    it("returns the entries", async () => {
      respond(json(200, { entries: [LEDGER_ENTRY] }));

      expect(await client().getLedger()).toEqual([LEDGER_ENTRY]);
      expect(recorded().method).toBe("GET");
      expect(recorded().url.search).toBe("");
      expect(recorded().body).toBeUndefined();
      expect(recorded().headers).not.toHaveProperty("content-type");
    });

    it("sends agentId and limit as query parameters", async () => {
      respond(json(200, { entries: [] }));

      await client().getLedger({ agentId: "agent 1&x=y", limit: 25 });

      const { searchParams } = recorded().url;
      expect(searchParams.get("agentId")).toBe("agent 1&x=y");
      expect(searchParams.get("limit")).toBe("25");
      expect([...searchParams.keys()]).toEqual(["agentId", "limit"]);
    });

    it.each([
      ["a missing entries array", 200, {}],
      ["a malformed entry", 200, { entries: [{ ...LEDGER_ENTRY, amountUsd: "25" }] }],
      ["an error status", 400, { error: "VALIDATION_FAILED", message: "bad limit" }],
    ])("throws on %s", async (_label, status, body) => {
      respond(json(status, body));

      expect(await caught(client().getLedger())).toBeInstanceOf(AgentFirewallApiError);
    });
  });

  describe("transport failures", () => {
    it("throws AgentFirewallTimeoutError when the API does not answer in time", async () => {
      fetchMock.mockImplementation(
        (_input, init) =>
          new Promise((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              reject(init.signal?.reason as Error);
            });
          }),
      );

      const error = await caught(
        new AgentFirewallClient({ apiKey: API_KEY, timeoutMs: 40 }).evaluateAndSign(TRANSACTION),
      );

      expect(error).toBeInstanceOf(AgentFirewallTimeoutError);
      expect(error).toMatchObject({
        timeoutMs: 40,
        message: "The firewall API did not respond within 40ms",
      });
    });

    it("passes an abort signal with every request", async () => {
      respond(json(200, { entries: [] }));

      await new AgentFirewallClient().getLedger();

      expect(fetchMock.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    });

    it("wraps a network failure and keeps the cause", async () => {
      const failure = new TypeError("fetch failed");
      respond(failure);

      const error = await caught(new AgentFirewallClient({ apiKey: API_KEY }).getLedger());

      expect(error).toBeInstanceOf(AgentFirewallError);
      expect(error).not.toBeInstanceOf(AgentFirewallApiError);
      expect((error as Error).message).toBe("Could not reach the firewall API");
      expect((error as Error).cause).toBe(failure);
    });

    it("never puts the API key in an error", async () => {
      respond(json(500, { message: "boom" }), new TypeError("fetch failed"));
      const client = new AgentFirewallClient({ apiKey: API_KEY });

      const apiError = await caught(client.getLedger());
      const networkError = await caught(client.getLedger());

      for (const error of [apiError, networkError]) {
        expect(`${String(error)} ${JSON.stringify(error)}`).not.toContain(API_KEY);
      }
      expect(JSON.stringify(client)).not.toContain(API_KEY.slice(4));
      expect(inspect(client, { depth: 5, showHidden: true })).not.toContain(API_KEY.slice(4));
    });
  });
});
