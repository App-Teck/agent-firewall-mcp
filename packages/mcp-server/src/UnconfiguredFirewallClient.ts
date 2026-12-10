import type { FirewallClientPort } from "./FirewallMcpServer.js";
import { McpServerConfig, McpServerConfigError } from "./McpServerConfig.js";

/**
 * Stands in for the firewall client while no API key is configured. It makes
 * no network call: every operation rejects with instructions for setting the
 * key, which the MCP server reports to the agent as a tool error — and, for an
 * evaluation, as "not approved".
 */
export class UnconfiguredFirewallClient implements FirewallClientPort {
  public evaluateAndSign(): Promise<never> {
    return UnconfiguredFirewallClient.refuse();
  }

  public getPolicy(): Promise<never> {
    return UnconfiguredFirewallClient.refuse();
  }

  public getLedger(): Promise<never> {
    return UnconfiguredFirewallClient.refuse();
  }

  private static refuse(): Promise<never> {
    return Promise.reject(new McpServerConfigError(McpServerConfig.MISSING_API_KEY_MESSAGE));
  }
}
