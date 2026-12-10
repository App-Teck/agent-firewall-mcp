# Agent Firewall: MCP server and TypeScript SDK

[![npm: MCP server](https://img.shields.io/npm/v/%40appteck%2Fagent-firewall-mcp?label=mcp)](https://www.npmjs.com/package/@appteck/agent-firewall-mcp)
[![npm: SDK](https://img.shields.io/npm/v/%40appteck%2Fagent-firewall-sdk?label=sdk)](https://www.npmjs.com/package/@appteck/agent-firewall-sdk)
[![MCP Registry](https://img.shields.io/badge/MCP%20Registry-ai.appteck%2Fagent--firewall-blue)](https://registry.modelcontextprotocol.io/v0/servers?search=ai.appteck/agent-firewall)
[![license: MIT](https://img.shields.io/badge/license-MIT-green)](./LICENSE)
[![Appteck Agent Payment Firewall MCP server](https://glama.ai/mcp/servers/App-Teck/agent-firewall-mcp/badges/score.svg)](https://glama.ai/mcp/servers/App-Teck/agent-firewall-mcp)

A pre-flight check for AI agent payments. Before an agent's wallet signs an on-chain transaction, the [Agent Firewall](https://appteck.ai) checks it against a spend policy, simulates it on chain, and screens it for prompt injection. It works with any wallet: the firewall never holds keys or funds.

This repository contains the **Agent Firewall MCP server** and its TypeScript SDK, with full source. The MCP server is a local stdio server that you install and run yourself (`npx -y @appteck/agent-firewall-mcp`); it is not a hosted MCP endpoint. Like MCP servers for other APIs, it calls a backend to do its work: the Agent Firewall API at `api.appteck.ai`, which needs an API key. A free key (500 evaluations a month) and a sandbox are at [appteck.ai](https://appteck.ai).

## Quickstart: MCP server

For Claude Code, Claude Desktop, Cursor and any other MCP client. No install step; `npx` fetches it.

```bash
AGENT_FIREWALL_API_KEY=af_live_your_key npx -y @appteck/agent-firewall-mcp
```

Claude Code:

```bash
claude mcp add agent-firewall --env AGENT_FIREWALL_API_KEY=af_live_your_key -- npx -y @appteck/agent-firewall-mcp
```

Docker (the [Dockerfile](./packages/mcp-server/Dockerfile) installs the published package):

```bash
docker build -t agent-firewall-mcp packages/mcp-server
docker run -i --rm -e AGENT_FIREWALL_API_KEY=af_live_your_key agent-firewall-mcp
```

The server starts and lists its tools without a key; a key is only needed to call a tool.

Cursor (`.cursor/mcp.json`) and Claude Desktop (`claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "agent-firewall": {
      "command": "npx",
      "args": ["-y", "@appteck/agent-firewall-mcp"],
      "env": { "AGENT_FIREWALL_API_KEY": "af_live_your_key" }
    }
  }
}
```

The server gives the agent two tools:

| Tool | What it does |
| --- | --- |
| `evaluate_and_sign_transaction` | Checks a proposed transaction before it is sent; returns an approval with a signed attestation, or a rejection with a reason and a suggested fix |
| `get_firewall_policy_and_ledger` | The agent's policy, remaining budget and recent decisions |

Full details: [packages/mcp-server](./packages/mcp-server).

### Try it on Glama

The server is listed on [Glama](https://glama.ai/mcp/servers/App-Teck/agent-firewall-mcp), where you can browse its tools and quality score and test it online with the [MCP Inspector](https://glama.ai/mcp/inspector) before installing.

## Quickstart: TypeScript SDK

```bash
npm install @appteck/agent-firewall-sdk
```

```ts
import { AgentFirewallClient } from "@appteck/agent-firewall-sdk";

const firewall = new AgentFirewallClient({ apiKey: process.env.AGENT_FIREWALL_API_KEY });

// Once: say what the agent may do.
await firewall.upsertPolicy("shopping-agent", {
  maxTxUsd: 25,
  hourlyCapUsd: 100,
  dailyCapUsd: 500,
  allowedDestinations: ["0xYourMerchantAddress"],
  allowedTokens: ["0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"], // USDC on Base
  cooldownSeconds: 0,
});

// Before every transaction: ask the firewall.
const decision = await firewall.evaluateAndSign({
  agentId: "shopping-agent",
  chainId: 8453,
  walletAddress: "0xYourAgentWallet",
  to: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  tokenAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  data: "0xa9059cbb…", // the ERC-20 transfer calldata
  context: "Pay the weather API for this month's forecasts.",
});

if (!decision.approved) {
  console.log(decision.rejectionCode, decision.suggestedAction);
}
```

Full details: [packages/sdk](./packages/sdk).

## What the firewall checks

1. **Policy**: per-transaction limit, hourly and daily caps, allowed destinations and tokens, cooldown.
2. **Simulation**: the transaction is run against the chain (Base) before it is sent.
3. **Prompt injection**: the calldata and the agent's stated reason are screened by an AI risk model.

If any of its dependencies is unavailable, the firewall rejects rather than guesses.

## Paying for it

- **API key**: free tier from [appteck.ai](https://appteck.ai/#pricing).
- **x402**: no account; the API accepts $0.01 USDC on Base per call from any x402 client. The SDK can pay this way through its `x402PaymentProvider` option.

## Packages

| Package | npm | What it is |
| --- | --- | --- |
| [packages/mcp-server](./packages/mcp-server) | `@appteck/agent-firewall-mcp` | MCP server (stdio) |
| [packages/sdk](./packages/sdk) | `@appteck/agent-firewall-sdk` | TypeScript client |
| [packages/shared](./packages/shared) | `@appteck/shared` | Shared types and Zod schemas |

The MCP server's implementation is in [packages/mcp-server/src](./packages/mcp-server/src): tool definitions, input validation, budget estimation and the stdio entry point. The Agent Firewall API it calls is a separate service; `AGENT_FIREWALL_API_URL` selects which deployment it talks to.

## Development

Requires Node.js 22 and pnpm.

```bash
pnpm install
pnpm build
pnpm test
```

## License

MIT
