import {
  AgentFirewallApiError,
  AgentFirewallTimeoutError,
} from "@appteck/agent-firewall-sdk";
import type {
  AuditLogEntry,
  EvaluationDecisionResponse,
  PolicyResponse,
} from "@appteck/agent-firewall-sdk";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FirewallMcpServer } from "./FirewallMcpServer.js";
import { PackageInfo } from "./PackageInfo.js";
import type { FirewallClientPort } from "./FirewallMcpServer.js";

const WALLET = "0x1111111111111111111111111111111111111111";
const MERCHANT = "0x2222222222222222222222222222222222222222";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const NOW = new Date("2026-01-15T10:20:00.000Z");

const TRANSACTION = {
  agentId: "agent-1",
  chainId: 8453,
  walletAddress: WALLET,
  to: USDC,
  tokenAddress: USDC,
  data: "0xa9059cbb",
  context: "Pay invoice #42",
};

const APPROVED: EvaluationDecisionResponse = {
  approved: true,
  decisionId: "dec_1",
  signedPayload: "0xabcdef",
  signerAddress: WALLET,
  expiresAt: "2026-01-15T10:25:00.000Z",
  remainingHourlyCapUsd: 175,
};

const REJECTED: EvaluationDecisionResponse = {
  approved: false,
  decisionId: "dec_2",
  rejectionCode: "MAX_TX_EXCEEDED",
  reason: "Transaction value 75.00 USD exceeds the per-transaction limit of 50.00 USD.",
  suggestedAction: "Reduce the amount to 50.00 USD or less.",
};

const POLICY: PolicyResponse = {
  id: "p1",
  agentId: "agent-1",
  name: "default",
  config: {
    maxTxUsd: 50,
    hourlyCapUsd: 200,
    dailyCapUsd: 1000,
    allowedDestinations: [MERCHANT],
    allowedTokens: [USDC],
    cooldownSeconds: 30,
  },
  isActive: true,
  updatedAt: "2026-01-10T00:00:00.000Z",
};

let entryCounter = 0;
const entry = (overrides: Partial<AuditLogEntry> = {}): AuditLogEntry => {
  entryCounter += 1;
  return {
    id: `e${entryCounter}`,
    decisionId: `dec_${entryCounter}`,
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
    createdAt: "2026-01-15T10:05:00.000Z",
    ...overrides,
  };
};

type Mocked = { [K in keyof FirewallClientPort]: ReturnType<typeof vi.fn<FirewallClientPort[K]>> };

describe("FirewallMcpServer", () => {
  let firewall: Mocked;
  let server: FirewallMcpServer;
  let agent: Client;

  /** Calls a tool as a real MCP client would and parses its JSON text. */
  const call = async (
    name: string,
    args: Record<string, unknown>,
  ): Promise<{ isError: boolean; payload: Record<string, unknown>; raw: string }> => {
    const result = await agent.callTool({ name, arguments: args });
    const content = result.content as { type: string; text: string }[];
    const raw = content[0]?.text ?? "";
    let payload: Record<string, unknown> = {};
    try {
      payload = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      // Protocol-level errors (e.g. invalid arguments) are plain text.
    }
    return { isError: result.isError === true, payload, raw };
  };

  beforeEach(async () => {
    firewall = {
      evaluateAndSign: vi.fn<FirewallClientPort["evaluateAndSign"]>().mockResolvedValue(APPROVED),
      getPolicy: vi.fn<FirewallClientPort["getPolicy"]>().mockResolvedValue(POLICY),
      getLedger: vi.fn<FirewallClientPort["getLedger"]>().mockResolvedValue([]),
    };
    server = new FirewallMcpServer(firewall, { clock: () => NOW });
    agent = new Client({ name: "test-agent", version: "1.0.0" });

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    await agent.connect(clientTransport);
  });

  afterEach(async () => {
    await agent.close();
    await server.close();
  });

  describe("tool listing", () => {
    it("identifies itself and exposes exactly the two firewall tools", async () => {
      const { tools } = await agent.listTools();

      expect(agent.getServerVersion()).toMatchObject({
        name: "agent-firewall",
        version: PackageInfo.current.version,
      });
      expect(tools.map((tool) => tool.name).sort()).toEqual([
        "evaluate_and_sign_transaction",
        "get_firewall_policy_and_ledger",
      ]);
    });

    it("describes the evaluate tool's inputs so an agent can call it", async () => {
      const { tools } = await agent.listTools();
      const tool = tools.find((candidate) => candidate.name === "evaluate_and_sign_transaction");

      expect(tool?.description).toContain("BEFORE sending it");
      expect(tool?.inputSchema.required?.sort()).toEqual(["agentId", "chainId", "to", "walletAddress"]);
      expect(Object.keys(tool?.inputSchema.properties ?? {}).sort()).toEqual([
        "agentId",
        "chainId",
        "context",
        "data",
        "to",
        "tokenAddress",
        "value",
        "walletAddress",
      ]);
      expect(tool?.annotations?.readOnlyHint).toBe(false);
    });

    it("marks the ledger tool read-only and requires only agentId", async () => {
      const { tools } = await agent.listTools();
      const tool = tools.find((candidate) => candidate.name === "get_firewall_policy_and_ledger");

      expect(tool?.inputSchema.required).toEqual(["agentId"]);
      expect(tool?.annotations?.readOnlyHint).toBe(true);
    });
  });

  describe("evaluate_and_sign_transaction", () => {
    it("forwards the transaction to the firewall and returns the signed approval", async () => {
      const { isError, payload } = await call("evaluate_and_sign_transaction", TRANSACTION);

      expect(firewall.evaluateAndSign).toHaveBeenCalledExactlyOnceWith(TRANSACTION);
      expect(isError).toBe(false);
      expect(payload).toEqual({
        approved: true,
        decisionId: "dec_1",
        signedPayload: "0xabcdef",
        signerAddress: WALLET,
        expiresAt: "2026-01-15T10:25:00.000Z",
        remainingHourlyCapUsd: 175,
        nextStep: expect.stringContaining("You may send exactly this transaction") as string,
      });
    });

    it("omits optional fields the agent did not supply", async () => {
      const { tokenAddress: _token, data: _data, context: _context, ...minimal } = TRANSACTION;

      await call("evaluate_and_sign_transaction", minimal);

      expect(firewall.evaluateAndSign).toHaveBeenCalledExactlyOnceWith(minimal);
    });

    it("returns a rejection as a normal result with the code and how to self-correct", async () => {
      firewall.evaluateAndSign.mockResolvedValue(REJECTED);

      const { isError, payload } = await call("evaluate_and_sign_transaction", TRANSACTION);

      expect(isError).toBe(false);
      expect(payload).toEqual({
        approved: false,
        decisionId: "dec_2",
        rejectionCode: "MAX_TX_EXCEEDED",
        reason: REJECTED.reason,
        suggestedAction: "Reduce the amount to 50.00 USD or less.",
        nextStep: expect.stringContaining("Do NOT send this transaction") as string,
      });
      expect(payload).not.toHaveProperty("signedPayload");
    });

    it.each([
      ["the API is unreachable", new Error("Could not reach the firewall API")],
      ["the API times out", new AgentFirewallTimeoutError(10_000)],
      ["the API answers with an error", new AgentFirewallApiError("Firewall API error (HTTP 500): boom", 500, {})],
      ["a non-Error is thrown", "boom"],
    ])("fails closed when %s: tells the agent not to send", async (_label, thrown) => {
      firewall.evaluateAndSign.mockRejectedValue(thrown);

      const { isError, payload } = await call("evaluate_and_sign_transaction", TRANSACTION);

      expect(isError).toBe(true);
      expect(payload["approved"]).toBe(false);
      expect(payload["nextStep"]).toContain("Do NOT send it");
      expect(payload).not.toHaveProperty("signedPayload");
    });

    it("does not leak stack traces", async () => {
      firewall.evaluateAndSign.mockRejectedValue(new Error("boom"));

      const { raw } = await call("evaluate_and_sign_transaction", TRANSACTION);

      expect(raw).not.toMatch(/\n\s+at /);
      expect(raw).not.toContain("stack");
      expect(raw).not.toContain(".ts:");
    });

    it.each([
      ["a missing wallet address", { ...TRANSACTION, walletAddress: undefined }],
      ["a malformed address", { ...TRANSACTION, to: "0x123" }],
      ["a numeric value", { ...TRANSACTION, value: 5 }],
      ["non-hex calldata", { ...TRANSACTION, data: "transfer()" }],
    ])("rejects %s before calling the firewall", async (_label, args) => {
      const { isError } = await call("evaluate_and_sign_transaction", args);

      expect(isError).toBe(true);
      expect(firewall.evaluateAndSign).not.toHaveBeenCalled();
    });
  });

  describe("get_firewall_policy_and_ledger", () => {
    it("returns the policy, a full budget when nothing was spent, and no decisions", async () => {
      const { isError, payload } = await call("get_firewall_policy_and_ledger", { agentId: "agent-1" });

      expect(isError).toBe(false);
      expect(firewall.getPolicy).toHaveBeenCalledExactlyOnceWith("agent-1");
      expect(firewall.getLedger).toHaveBeenCalledExactlyOnceWith({ agentId: "agent-1", limit: 1000 });
      expect(payload).toMatchObject({
        agentId: "agent-1",
        policy: {
          name: "default",
          maxTxUsd: 50,
          hourlyCapUsd: 200,
          dailyCapUsd: 1000,
          allowedDestinations: [MERCHANT],
          allowedTokens: [USDC],
          cooldownSeconds: 30,
        },
        budget: {
          maxTxUsd: 50,
          spentThisHourUsd: 0,
          remainingHourlyCapUsd: 200,
          spentTodayUsd: 0,
          remainingDailyCapUsd: 1000,
          maxSpendableNowUsd: 50,
          cooldownRemainingSeconds: 0,
          hourlyWindowResetsAt: "2026-01-15T11:00:00.000Z",
          dailyWindowResetsAt: "2026-01-16T00:00:00.000Z",
          complete: true,
        },
        recentDecisions: [],
      });
    });

    it("computes remaining caps from approved spend in the current UTC hour and day", async () => {
      firewall.getLedger.mockResolvedValue([
        entry({ amountUsd: 30, createdAt: "2026-01-15T10:10:00.000Z" }), // this hour
        entry({ amountUsd: 40, createdAt: "2026-01-15T10:00:00.000Z" }), // this hour (boundary)
        entry({ amountUsd: 100, createdAt: "2026-01-15T09:59:59.000Z" }), // today, previous hour
        entry({ amountUsd: 500, createdAt: "2026-01-14T23:59:59.000Z" }), // yesterday
        entry({ amountUsd: 45, approved: false, rejectionCode: "CAP_EXCEEDED", reason: "cap", createdAt: "2026-01-15T10:15:00.000Z" }),
      ]);

      const { payload } = await call("get_firewall_policy_and_ledger", { agentId: "agent-1" });

      expect(payload["budget"]).toMatchObject({
        spentThisHourUsd: 70,
        remainingHourlyCapUsd: 130,
        spentTodayUsd: 170,
        remainingDailyCapUsd: 830,
        maxSpendableNowUsd: 50,
        complete: true,
      });
    });

    it("limits what can be spent now to the smallest remaining allowance", async () => {
      firewall.getLedger.mockResolvedValue([
        entry({ amountUsd: 190, createdAt: "2026-01-15T10:01:00.000Z" }),
      ]);

      const { payload } = await call("get_firewall_policy_and_ledger", { agentId: "agent-1" });

      expect(payload["budget"]).toMatchObject({ remainingHourlyCapUsd: 10, maxSpendableNowUsd: 10 });
    });

    it("never reports a negative remaining cap", async () => {
      firewall.getLedger.mockResolvedValue([
        entry({ amountUsd: 5000, createdAt: "2026-01-15T10:01:00.000Z" }),
      ]);

      const { payload } = await call("get_firewall_policy_and_ledger", { agentId: "agent-1" });

      expect(payload["budget"]).toMatchObject({
        remainingHourlyCapUsd: 0,
        remainingDailyCapUsd: 0,
        maxSpendableNowUsd: 0,
      });
    });

    it("reports the cooldown left after the last approved transaction", async () => {
      firewall.getLedger.mockResolvedValue([
        entry({ approved: false, rejectionCode: "CAP_EXCEEDED", reason: "cap", createdAt: "2026-01-15T10:19:59.000Z" }),
        entry({ createdAt: "2026-01-15T10:19:50.000Z" }), // 10s ago, 30s cooldown
      ]);

      const { payload } = await call("get_firewall_policy_and_ledger", { agentId: "agent-1" });

      expect(payload["budget"]).toMatchObject({ cooldownRemainingSeconds: 20 });
    });

    it("sums fractional amounts without floating-point noise", async () => {
      firewall.getLedger.mockResolvedValue([
        entry({ amountUsd: 0.1, createdAt: "2026-01-15T10:01:00.000Z" }),
        entry({ amountUsd: 0.2, createdAt: "2026-01-15T10:02:00.000Z" }),
      ]);

      const { payload } = await call("get_firewall_policy_and_ledger", { agentId: "agent-1" });

      expect(payload["budget"]).toMatchObject({ spentThisHourUsd: 0.3, remainingHourlyCapUsd: 199.7 });
    });

    it("flags the estimate as incomplete when the ledger page may be cut short", async () => {
      firewall.getLedger.mockResolvedValue(
        Array.from({ length: 1000 }, () => entry({ amountUsd: 0.01, createdAt: "2026-01-15T10:01:00.000Z" })),
      );

      const { payload } = await call("get_firewall_policy_and_ledger", { agentId: "agent-1" });

      expect(payload["budget"]).toMatchObject({ complete: false });
    });

    it("keeps the estimate complete when a full page reaches back before today", async () => {
      firewall.getLedger.mockResolvedValue([
        ...Array.from({ length: 999 }, () => entry({ amountUsd: 0.01, createdAt: "2026-01-15T10:01:00.000Z" })),
        entry({ createdAt: "2026-01-14T12:00:00.000Z" }),
      ]);

      const { payload } = await call("get_firewall_policy_and_ledger", { agentId: "agent-1" });

      expect(payload["budget"]).toMatchObject({ complete: true });
    });

    it("returns the most recent decisions, 20 by default, trimmed to what an agent needs", async () => {
      firewall.getLedger.mockResolvedValue(
        Array.from({ length: 30 }, (_unused, index) =>
          entry({ decisionId: `dec_${index}`, createdAt: "2026-01-14T10:00:00.000Z" }),
        ),
      );

      const { payload } = await call("get_firewall_policy_and_ledger", { agentId: "agent-1" });
      const decisions = payload["recentDecisions"] as Record<string, unknown>[];

      expect(decisions).toHaveLength(20);
      expect(decisions[0]).toEqual({
        decisionId: "dec_0",
        createdAt: "2026-01-14T10:00:00.000Z",
        approved: true,
        amountUsd: 25,
        toAddress: USDC,
        rejectionCode: null,
        reason: null,
      });
    });

    it("honours a custom decision limit", async () => {
      firewall.getLedger.mockResolvedValue(Array.from({ length: 30 }, () => entry()));

      const { payload } = await call("get_firewall_policy_and_ledger", { agentId: "agent-1", limit: 3 });

      expect(payload["recentDecisions"]).toHaveLength(3);
    });

    it("says so when the agent has no policy", async () => {
      firewall.getPolicy.mockResolvedValue(null);
      firewall.getLedger.mockResolvedValue([entry({ approved: false, rejectionCode: "DESTINATION_NOT_ALLOWED", reason: "no policy" })]);

      const { isError, payload } = await call("get_firewall_policy_and_ledger", { agentId: "agent-1" });

      expect(isError).toBe(false);
      expect(payload).toMatchObject({ policy: null, budget: null });
      expect(payload["note"]).toContain("no active policy");
      expect(payload["recentDecisions"]).toHaveLength(1);
    });

    it("reports an error, and no budget, when the firewall cannot be reached", async () => {
      firewall.getLedger.mockRejectedValue(new Error("Could not reach the firewall API"));

      const { isError, payload } = await call("get_firewall_policy_and_ledger", { agentId: "agent-1" });

      expect(isError).toBe(true);
      expect(payload).toEqual({
        error: "Could not reach the firewall API",
        nextStep: expect.stringContaining("Do not assume any budget") as string,
      });
    });

    it.each([
      ["a missing agentId", {}],
      ["a limit of 0", { agentId: "agent-1", limit: 0 }],
      ["a limit above 100", { agentId: "agent-1", limit: 101 }],
    ])("rejects %s before calling the firewall", async (_label, args) => {
      const { isError } = await call("get_firewall_policy_and_ledger", args);

      expect(isError).toBe(true);
      expect(firewall.getLedger).not.toHaveBeenCalled();
    });
  });

  it("reports an unknown tool as an error", async () => {
    const outcome = await agent
      .callTool({ name: "transfer_all_funds", arguments: {} })
      .then((result) => result.isError === true, () => true);

    expect(outcome).toBe(true);
  });
});
