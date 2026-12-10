# @appteck/agent-firewall-mcp

[![npm version](https://img.shields.io/npm/v/%40appteck%2Fagent-firewall-mcp)](https://www.npmjs.com/package/@appteck/agent-firewall-mcp)
[![MCP Registry](https://img.shields.io/badge/MCP%20Registry-ai.appteck%2Fagent--firewall-blue)](https://registry.modelcontextprotocol.io/v0/servers?search=ai.appteck/agent-firewall)
[![license: MIT](https://img.shields.io/npm/l/%40appteck%2Fagent-firewall-mcp)](https://www.npmjs.com/package/@appteck/agent-firewall-mcp)

A [Model Context Protocol](https://modelcontextprotocol.io) server that puts the [Agent Firewall](https://appteck.ai) in front of an AI agent's on-chain transactions: spend policy, EVM simulation and a prompt-injection check, before any wallet signs. It runs over stdio and works with Claude Code, Claude Desktop, Cursor and any other MCP client.

```bash
AGENT_FIREWALL_API_KEY=af_live_your_key npx -y @appteck/agent-firewall-mcp
```

Requires Node.js 22 or later and a firewall API key (free at [appteck.ai](https://appteck.ai/#pricing)).

## 1. Get a free API key

Go to [appteck.ai](https://appteck.ai/#pricing), enter your email in the **Free** card and copy the `af_live_…` key. It is shown once, so save it. If you also enter an agent name, the key comes with a starter policy for that agent.

The Free tier allows 500 evaluations a month and policies up to $25 per transaction, $100 an hour and $500 a day.

## 2. Add the server to your MCP client

No install step is needed; `npx` fetches the package.

### Claude Code

```bash
claude mcp add agent-firewall --env AGENT_FIREWALL_API_KEY=af_live_your_key -- npx -y @appteck/agent-firewall-mcp
```

Add `--scope project` to write it to the project's `.mcp.json` for your team instead. In a shared `.mcp.json`, do not commit a real key; reference an environment variable: `"AGENT_FIREWALL_API_KEY": "${AGENT_FIREWALL_API_KEY}"`.

### Cursor

Add this to `~/.cursor/mcp.json` (all projects) or `.cursor/mcp.json` (one project):

```json
{
  "mcpServers": {
    "agent-firewall": {
      "command": "npx",
      "args": ["-y", "@appteck/agent-firewall-mcp"],
      "env": {
        "AGENT_FIREWALL_API_KEY": "af_live_your_key"
      }
    }
  }
}
```

### Claude Desktop

Open **Settings → Developer → Edit Config** and add the same `mcpServers` block as for Cursor to `claude_desktop_config.json` (macOS: `~/Library/Application Support/Claude/`, Windows: `%APPDATA%\Claude\`). Restart Claude Desktop afterwards.

## 3. Give the agent a policy

The firewall rejects everything for an agent that has no policy, and a starter policy allows no destinations yet. Set the addresses your agent may pay with the [SDK](https://www.npmjs.com/package/@appteck/agent-firewall-sdk):

```ts
import { AgentFirewallClient } from "@appteck/agent-firewall-sdk";

const firewall = new AgentFirewallClient({ apiKey: process.env.AGENT_FIREWALL_API_KEY });
await firewall.upsertPolicy("shopping-agent", {
  maxTxUsd: 25,
  hourlyCapUsd: 100,
  dailyCapUsd: 500,
  allowedDestinations: ["0xYourMerchantAddress…"],
  allowedTokens: ["0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"], // USDC on Base
  cooldownSeconds: 0,
});
```

## Environment variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `AGENT_FIREWALL_API_KEY` | to call a tool | none | Your firewall API key |
| `AGENT_FIREWALL_API_URL` | no | `https://api.appteck.ai` | Firewall API origin |

The server starts and lists its tools without a key, so MCP clients and directories can inspect it. Until a key is set, every tool call returns an error that says how to set one, and an evaluation comes back as not approved. Versions up to 0.1.1 used `FIREWALL_API_KEY` and `FIREWALL_API_URL`; those names still work.

## MCP Registry

This server is described for the [official MCP Registry](https://registry.modelcontextprotocol.io) as `ai.appteck/agent-firewall` (see `server.json` in the source).

## Tools

### `evaluate_and_sign_transaction`

Submits a proposed transaction to the firewall **before** it is sent.

| Input | Required | Description |
| --- | --- | --- |
| `agentId` | yes | The agent's identifier, as configured in its policy |
| `chainId` | yes | EIP-155 chain id, e.g. `8453` for Base |
| `walletAddress` | yes | The wallet that will send the transaction |
| `to` | yes | The transaction's `to` address (the token contract for an ERC-20 transfer) |
| `data` | no | Hex calldata; omit for a plain native transfer |
| `value` | no | Native value in wei, as a decimal string |
| `tokenAddress` | no | The ERC-20 token being moved |
| `context` | no | Why the agent is making this transaction; used for risk analysis |

Approved:

```json
{
  "approved": true,
  "decisionId": "dec_…",
  "signedPayload": "0x…",
  "signerAddress": "0x…",
  "expiresAt": "2026-01-15T10:25:00.000Z",
  "remainingHourlyCapUsd": 175,
  "nextStep": "Approved. You may send exactly this transaction, unchanged, before expiresAt. …"
}
```

Rejected:

```json
{
  "approved": false,
  "decisionId": "dec_…",
  "rejectionCode": "MAX_TX_EXCEEDED",
  "reason": "Transaction value 75.00 USD exceeds the per-transaction limit of 50.00 USD.",
  "suggestedAction": "Reduce the amount to 50.00 USD or less, …",
  "nextStep": "Rejected. Do NOT send this transaction. …"
}
```

A rejection is a normal tool result, so the agent can read `suggestedAction`, correct the transaction and try again. If the firewall cannot be reached, the tool returns an error that tells the agent not to send the transaction.

`signedPayload` is the firewall's attestation that it approved this exact transaction. It is not a signed transaction; the agent's wallet still signs and sends it.

### `get_firewall_policy_and_ledger`

| Input | Required | Description |
| --- | --- | --- |
| `agentId` | yes | The agent to look up |
| `limit` | no | Recent decisions to return (default 20, max 100) |

Returns the agent's `policy`, an estimated `budget` (remaining hourly and daily caps, cooldown), and `recentDecisions`. The budget is estimated from approved entries in the audit ledger; the firewall's own counters decide when a transaction is evaluated. `budget.complete` is `false` if the agent made more decisions today than one ledger page holds.

## Running it directly

```bash
AGENT_FIREWALL_API_KEY=af_live_your_key npx -y @appteck/agent-firewall-mcp   # speaks MCP on stdio
```

With Docker (the image installs the published package):

```bash
docker build -t agent-firewall-mcp packages/mcp-server
docker run -i --rm -e AGENT_FIREWALL_API_KEY=af_live_your_key agent-firewall-mcp
```

The installed binary is named `agent-firewall-mcp`. `--help` prints usage and the environment variables; `--version` prints the version. Any other argument is rejected.

## License

MIT
