import type { AgentFirewallClient } from "@appteck/agent-firewall-sdk";
import { EvaluateTransactionRequestSchema } from "@appteck/shared";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";

import { BudgetCalculator } from "./BudgetCalculator.js";
import { PackageInfo } from "./PackageInfo.js";

/** The slice of the SDK client the MCP server depends on. */
export type FirewallClientPort = Pick<
  AgentFirewallClient,
  "evaluateAndSign" | "getPolicy" | "getLedger"
>;

export interface FirewallMcpServerOptions {
  /** Injected for deterministic budget windows in tests. */
  readonly clock?: () => Date;
}

const transactionShape = EvaluateTransactionRequestSchema.shape;

const EVALUATE_INPUT = {
  agentId: transactionShape.agentId.describe(
    "Your agent identifier, as configured in the firewall policy.",
  ),
  chainId: transactionShape.chainId.describe("EIP-155 chain id, e.g. 8453 for Base."),
  walletAddress: transactionShape.walletAddress.describe(
    "The wallet that will send the transaction (0x-prefixed, 20 bytes).",
  ),
  to: transactionShape.to.describe(
    "The transaction's `to` address. For an ERC-20 transfer this is the token contract.",
  ),
  data: z
    .string()
    .regex(/^0x[0-9a-fA-F]*$/)
    .optional()
    .describe('Hex calldata. Omit or use "0x" for a plain native transfer.'),
  value: z
    .string()
    .regex(/^(0|[1-9]\d*)$/)
    .optional()
    .describe('Native value in wei, as a decimal string. Defaults to "0".'),
  tokenAddress: transactionShape.tokenAddress.describe(
    "The ERC-20 token being moved, if any. Omit for native transfers.",
  ),
  context: transactionShape.context.describe(
    "Why you are making this transaction, in plain language. Used for risk analysis.",
  ),
};

const LEDGER_INPUT = {
  agentId: z
    .string()
    .min(1)
    .max(128)
    .describe("The agent whose policy, budget and recent decisions to fetch."),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe("How many recent decisions to return (default 20, max 100)."),
};

type EvaluateArgs = z.infer<z.ZodObject<typeof EVALUATE_INPUT>>;
type LedgerArgs = z.infer<z.ZodObject<typeof LEDGER_INPUT>>;

/** The ledger page used for budget maths; the API's maximum. */
const BUDGET_PAGE_LIMIT = 1000;
const DEFAULT_DECISION_LIMIT = 20;

/**
 * MCP server exposing the Agent Firewall to AI agents as two tools:
 * `evaluate_and_sign_transaction` and `get_firewall_policy_and_ledger`.
 *
 * Tool results are JSON text. A firewall rejection is a normal result (the
 * agent is expected to read it and self-correct); only a failure to reach a
 * verdict at all is reported as a tool error — and that, too, tells the agent
 * not to send the transaction.
 */
export class FirewallMcpServer {
  public static readonly NAME = "agent-firewall";
  /** The published package version, reported to MCP clients as the server version. */
  public static readonly VERSION = PackageInfo.current.version;

  private readonly server: McpServer;
  private readonly budget = new BudgetCalculator();
  private readonly clock: () => Date;

  public constructor(
    private readonly client: FirewallClientPort,
    options: FirewallMcpServerOptions = {},
  ) {
    this.clock = options.clock ?? ((): Date => new Date());
    this.server = new McpServer({
      name: FirewallMcpServer.NAME,
      version: FirewallMcpServer.VERSION,
    });
    this.registerTools();
  }

  /** Starts serving on a transport (stdio in production). */
  public async connect(transport: Transport): Promise<void> {
    await this.server.connect(transport);
  }

  public async close(): Promise<void> {
    await this.server.close();
  }

  /** Handler of `evaluate_and_sign_transaction`. */
  public async evaluateAndSignTransaction(args: EvaluateArgs): Promise<CallToolResult> {
    try {
      const decision = await this.client.evaluateAndSign({
        agentId: args.agentId,
        chainId: args.chainId,
        walletAddress: args.walletAddress,
        to: args.to,
        ...(args.data === undefined ? {} : { data: args.data }),
        ...(args.value === undefined ? {} : { value: args.value }),
        ...(args.tokenAddress === undefined ? {} : { tokenAddress: args.tokenAddress }),
        ...(args.context === undefined ? {} : { context: args.context }),
      });

      if (decision.approved) {
        return FirewallMcpServer.result({
          approved: true,
          decisionId: decision.decisionId,
          signedPayload: decision.signedPayload,
          signerAddress: decision.signerAddress,
          expiresAt: decision.expiresAt,
          remainingHourlyCapUsd: decision.remainingHourlyCapUsd,
          nextStep:
            "Approved. You may send exactly this transaction, unchanged, before expiresAt. Any change to it requires a new evaluation.",
        });
      }

      return FirewallMcpServer.result({
        approved: false,
        decisionId: decision.decisionId,
        rejectionCode: decision.rejectionCode,
        reason: decision.reason,
        suggestedAction: decision.suggestedAction,
        nextStep:
          "Rejected. Do NOT send this transaction. Follow suggestedAction, then call this tool again with the corrected transaction.",
      });
    } catch (error) {
      return FirewallMcpServer.failure(
        error,
        "The firewall could not evaluate this transaction. Do NOT send it. Treat this as a rejection and retry the evaluation later.",
        { approved: false },
      );
    }
  }

  /** Handler of `get_firewall_policy_and_ledger`. */
  public async getFirewallPolicyAndLedger(args: LedgerArgs): Promise<CallToolResult> {
    try {
      const [policy, entries] = await Promise.all([
        this.client.getPolicy(args.agentId),
        this.client.getLedger({ agentId: args.agentId, limit: BUDGET_PAGE_LIMIT }),
      ]);

      const recentDecisions = entries
        .slice(0, args.limit ?? DEFAULT_DECISION_LIMIT)
        .map((entry) => ({
          decisionId: entry.decisionId,
          createdAt: entry.createdAt,
          approved: entry.approved,
          amountUsd: entry.amountUsd,
          toAddress: entry.toAddress,
          rejectionCode: entry.rejectionCode,
          reason: entry.reason,
        }));

      if (policy === null) {
        return FirewallMcpServer.result({
          agentId: args.agentId,
          policy: null,
          budget: null,
          recentDecisions,
          note: "This agent has no active policy, so every transaction will be rejected. Ask the wallet owner to create one.",
        });
      }

      return FirewallMcpServer.result({
        agentId: args.agentId,
        policy: { name: policy.name, updatedAt: policy.updatedAt, ...policy.config },
        budget: this.budget.estimate(policy.config, entries, this.clock(), BUDGET_PAGE_LIMIT),
        recentDecisions,
        note: "The budget is an estimate derived from the audit ledger. The firewall's own counters decide when you call evaluate_and_sign_transaction.",
      });
    } catch (error) {
      return FirewallMcpServer.failure(
        error,
        "The firewall policy and ledger could not be fetched. Do not assume any budget is available.",
      );
    }
  }

  private registerTools(): void {
    this.server.registerTool(
      "evaluate_and_sign_transaction",
      {
        title: "Evaluate and sign a transaction",
        description:
          "Submit a proposed on-chain transaction to the payment firewall BEFORE sending it. " +
          "The firewall checks spending policy, simulates the transaction and scores its risk. " +
          "If approved you receive a signed approval (signedPayload). If rejected you receive a " +
          "rejectionCode and a suggestedAction explaining how to correct the transaction. " +
          "Never send a transaction that was rejected or could not be evaluated.",
        inputSchema: EVALUATE_INPUT,
        annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
      },
      (args) => this.evaluateAndSignTransaction(args),
    );

    this.server.registerTool(
      "get_firewall_policy_and_ledger",
      {
        title: "Get firewall policy, budget and recent decisions",
        description:
          "Fetch an agent's spending policy, its estimated remaining hourly and daily budget, " +
          "any active cooldown, and its recent firewall decisions. Call this before proposing a " +
          "transaction to check that it fits the budget and the allowlists.",
        inputSchema: LEDGER_INPUT,
        annotations: { readOnlyHint: true, openWorldHint: true },
      },
      (args) => this.getFirewallPolicyAndLedger(args),
    );
  }

  private static result(payload: Record<string, unknown>): CallToolResult {
    return { content: [{ type: "text", text: JSON.stringify(payload, null, 2) }] };
  }

  /** Reports an error without stack traces or credentials. */
  private static failure(
    error: unknown,
    nextStep: string,
    extra: Record<string, unknown> = {},
  ): CallToolResult {
    return {
      isError: true,
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              ...extra,
              error: error instanceof Error ? error.message : "Unknown error",
              nextStep,
            },
            null,
            2,
          ),
        },
      ],
    };
  }
}
