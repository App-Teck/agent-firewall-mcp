import { describe, expect, it } from "vitest";

import { FirewallMcpServer } from "./FirewallMcpServer.js";
import { McpServerConfig, McpServerConfigError } from "./McpServerConfig.js";
import { UnconfiguredFirewallClient } from "./UnconfiguredFirewallClient.js";

const text = (result: { content: unknown[] }): Record<string, unknown> =>
  JSON.parse((result.content[0] as { text: string }).text) as Record<string, unknown>;

describe("UnconfiguredFirewallClient", () => {
  it("rejects every operation with how to set the key", async () => {
    const client = new UnconfiguredFirewallClient();

    for (const attempt of [client.evaluateAndSign(), client.getPolicy(), client.getLedger()]) {
      const error: unknown = await attempt.catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(McpServerConfigError);
      expect((error as Error).message).toBe(McpServerConfig.MISSING_API_KEY_MESSAGE);
    }
  });

  it("makes an evaluation come back as not approved, telling the agent not to send", async () => {
    const server = new FirewallMcpServer(new UnconfiguredFirewallClient());

    const result = await server.evaluateAndSignTransaction({
      agentId: "agent-1",
      chainId: 8453,
      walletAddress: `0x${"1".repeat(40)}`,
      to: `0x${"2".repeat(40)}`,
    });

    expect(result.isError).toBe(true);
    const body = text(result);
    expect(body["approved"]).toBe(false);
    expect(body["error"]).toBe(McpServerConfig.MISSING_API_KEY_MESSAGE);
    expect(String(body["nextStep"])).toContain("Do NOT send");
  });

  it("makes the policy lookup fail with the same instructions", async () => {
    const server = new FirewallMcpServer(new UnconfiguredFirewallClient());

    const result = await server.getFirewallPolicyAndLedger({ agentId: "agent-1" });

    expect(result.isError).toBe(true);
    expect(text(result)["error"]).toBe(McpServerConfig.MISSING_API_KEY_MESSAGE);
  });
});
