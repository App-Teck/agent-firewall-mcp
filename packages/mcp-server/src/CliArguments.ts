/** What the command line asked the binary to do. */
export type CliCommand =
  | { readonly kind: "serve" }
  | { readonly kind: "help" }
  | { readonly kind: "version" }
  | { readonly kind: "invalid"; readonly argument: string };

/**
 * Parses the `agent-firewall-mcp` command line. The server takes no
 * arguments of its own: it is configured through environment variables and
 * speaks MCP on stdio. The only flags are `--help` and `--version`.
 */
export class CliArguments {
  public static parse(argv: readonly string[]): CliCommand {
    for (const argument of argv) {
      if (argument === "--help" || argument === "-h") {
        return { kind: "help" };
      }
      if (argument === "--version" || argument === "-v" || argument === "-V") {
        return { kind: "version" };
      }
    }
    // Anything else is a mistake; starting a server that silently ignores it
    // would leave the caller waiting on stdio with no explanation.
    const unknown = argv[0];
    return unknown === undefined ? { kind: "serve" } : { kind: "invalid", argument: unknown };
  }

  public static helpText(name: string, version: string): string {
    return [
      `${name} ${version}`,
      "",
      "MCP server that puts the Agent Firewall in front of an AI agent's on-chain",
      "transactions. It speaks the Model Context Protocol on stdio and is normally",
      "started by an MCP client (Claude Code, Claude Desktop, Cursor), not by hand.",
      "",
      "Usage:",
      "  agent-firewall-mcp              Start the server on stdio",
      "  agent-firewall-mcp --help       Show this help",
      "  agent-firewall-mcp --version    Show the version",
      "",
      "Environment:",
      "  AGENT_FIREWALL_API_KEY   Needed to call a tool. Free at https://appteck.ai",
      "  AGENT_FIREWALL_API_URL   Optional. Defaults to https://api.appteck.ai",
      "  (FIREWALL_API_KEY and FIREWALL_API_URL, used up to 0.1.1, still work.)",
      "",
      "Tools exposed:",
      "  evaluate_and_sign_transaction     Check a transaction before it is sent",
      "  get_firewall_policy_and_ledger    Policy, budget left and recent decisions",
      "",
      "MCP client config:",
      '  { "command": "npx", "args": ["-y", "@appteck/agent-firewall-mcp"],',
      '    "env": { "AGENT_FIREWALL_API_KEY": "af_live_..." } }',
      "",
      "Docs: https://www.npmjs.com/package/@appteck/agent-firewall-mcp",
    ].join("\n");
  }
}
