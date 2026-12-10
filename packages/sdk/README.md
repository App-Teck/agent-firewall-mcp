# @appteck/agent-firewall-sdk

TypeScript client for the [Agent Firewall](https://appteck.ai) API. Ask the firewall to evaluate a transaction before your AI agent's wallet signs it.

```bash
npm install @appteck/agent-firewall-sdk
```

Requires Node.js 22 or later. ESM only.

## Quickstart

```ts
import { AgentFirewallClient } from "@appteck/agent-firewall-sdk";

const firewall = new AgentFirewallClient({ apiKey: process.env.AGENT_FIREWALL_API_KEY });

const decision = await firewall.evaluateAndSign({
  agentId: "agent-1",
  chainId: 8453,
  walletAddress: "0x1111111111111111111111111111111111111111",
  to: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", // USDC on Base
  tokenAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  data: transferCalldata, // transfer(recipient, amount)
  context: "Pay invoice #42 to Acme", // the agent's intent, used for risk scoring
});

if (!decision.approved) {
  throw new Error(`${decision.rejectionCode}: ${decision.suggestedAction}`);
}
```

`evaluateAndSign` resolves for **both** outcomes. Always check `decision.approved`:

| `approved` | Fields you get |
| --- | --- |
| `true` | `signedPayload`, `signerAddress`, `expiresAt`, `remainingHourlyCapUsd` |
| `false` | `rejectionCode`, `reason`, `suggestedAction` |

`signedPayload` is the firewall's EIP-712 attestation that it approved this exact transaction. It is not a signed transaction: your agent's own wallet still signs and broadcasts.

## Options

| Option | Default | Purpose |
| --- | --- | --- |
| `baseUrl` | `https://api.appteck.ai` | API origin |
| `apiKey` | none | Sent as `x-api-key` |
| `timeoutMs` | `10000` | Deadline per HTTP request |
| `x402PaymentProvider` | none | Pays an HTTP 402 automatically (see below) |
| `fetch` | global `fetch` | Custom `fetch` implementation |

## Methods

```ts
// Create or replace an agent's spending policy.
await firewall.upsertPolicy("agent-1", {
  maxTxUsd: 50,
  hourlyCapUsd: 200,
  dailyCapUsd: 1000,
  allowedDestinations: ["0x2222222222222222222222222222222222222222"],
  allowedTokens: ["0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"],
  cooldownSeconds: 30,
});

// Read the active policy (null if the agent has none).
const policy = await firewall.getPolicy("agent-1");

// Recent decisions for your organization, newest first.
const entries = await firewall.getLedger({ agentId: "agent-1", limit: 20 });
```

## Rejection codes

| Code | Meaning |
| --- | --- |
| `MAX_TX_EXCEEDED` | The transaction is worth more than the policy's `maxTxUsd` |
| `CAP_EXCEEDED` | The hourly cap, daily cap or cooldown would be violated |
| `DESTINATION_NOT_ALLOWED` | A destination, token or calldata recipient is not allowlisted, the token cannot be priced, or the agent has no policy |
| `SIMULATION_FAILED` | The transaction would revert, or grants an unlimited or disproportionate approval |
| `HIGH_RISK_CALLDATA` | AI risk analysis flagged the transaction |
| `SERVICE_UNAVAILABLE_FAIL_CLOSED` | A dependency was unavailable, so the transaction was not evaluated; retry later |

## Errors

The client throws only when there is no decision to return.

| Error | When |
| --- | --- |
| `AgentFirewallPaymentRequiredError` | HTTP 402 and no payment provider (or the paid retry was refused). Carries `paymentRequired` |
| `AgentFirewallApiError` | Any other unexpected status or body. Carries `status` and `body` |
| `AgentFirewallTimeoutError` | No answer within `timeoutMs` |
| `AgentFirewallError` | Base class; also thrown for invalid input and network failures |

Invalid input is caught locally, before any request is sent.

## Paying per request with x402

Without an API key the API answers HTTP 402 with payment requirements. Supply a provider and the client pays and retries once:

```ts
const firewall = new AgentFirewallClient({
  x402PaymentProvider: async (paymentRequired) => {
    const requirements = paymentRequired.accepts[0];
    // Sign an EIP-3009 transferWithAuthorization for `requirements` with your
    // wallet and return the base64-encoded x402 payment payload.
    return buildX402PaymentHeader(requirements);
  },
});
```

The provider returns the value for the `X-PAYMENT` header (x402 version 1). Building that payload is up to you or an x402 client library; this SDK does not sign payments. Pay-per-call must be enabled on the server you call; a server with it disabled accepts API keys only.

## License

MIT
