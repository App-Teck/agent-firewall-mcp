#!/usr/bin/env node
import { AgentFirewallClient } from "@appteck/agent-firewall-sdk";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { CliArguments } from "./CliArguments.js";
import { FirewallMcpServer } from "./FirewallMcpServer.js";
import { McpServerConfig, McpServerConfigError } from "./McpServerConfig.js";
import { PackageInfo } from "./PackageInfo.js";

/**
 * Entrypoint. With no arguments it serves the firewall tools over stdio;
 * stdout then carries the MCP protocol, so all diagnostics go to stderr.
 * `--help` and `--version` print to stdout and exit without starting a server.
 */
async function main(): Promise<void> {
  const { name, version } = PackageInfo.current;
  const command = CliArguments.parse(process.argv.slice(2));

  switch (command.kind) {
    case "help":
      console.log(CliArguments.helpText(name, version));
      return;
    case "version":
      console.log(version);
      return;
    case "invalid":
      console.error(`agent-firewall-mcp: unknown argument "${command.argument}"`);
      console.error('Run "agent-firewall-mcp --help" for usage.');
      process.exitCode = 2;
      return;
    case "serve":
      break;
  }

  const config = McpServerConfig.fromEnv(process.env);
  const server = new FirewallMcpServer(
    new AgentFirewallClient({ baseUrl: config.apiUrl, apiKey: config.apiKey }),
  );

  await server.connect(new StdioServerTransport());
  console.error(`agent-firewall MCP server ${version} ready (API: ${config.apiUrl})`);
}

main().catch((error: unknown) => {
  console.error(
    error instanceof McpServerConfigError
      ? `agent-firewall MCP server: ${error.message}`
      : error,
  );
  process.exitCode = 1;
});
