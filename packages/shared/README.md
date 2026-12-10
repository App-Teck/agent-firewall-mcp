# @appteck/shared

Zod schemas and TypeScript types for the [Agent Firewall](https://appteck.ai) API. This is the wire contract shared by the API, the SDK and the MCP server.

Most projects should install [`@appteck/agent-firewall-sdk`](https://www.npmjs.com/package/@appteck/agent-firewall-sdk) instead, which re-exports the types you need. Use this package directly when you want to validate requests or responses yourself.

```bash
npm install @appteck/shared
```

Requires Node.js 22 or later. ESM only.

## Usage

```ts
import {
  EvaluateTransactionRequestSchema,
  EvaluationDecisionResponseSchema,
  type EvaluationDecisionResponse,
} from "@appteck/shared";

// Validate a transaction before sending it (applies defaults for data and value).
const request = EvaluateTransactionRequestSchema.parse({
  agentId: "agent-1",
  chainId: 8453,
  walletAddress: "0x1111111111111111111111111111111111111111",
  to: "0x2222222222222222222222222222222222222222",
});

// Validate what the API sent back.
const decision: EvaluationDecisionResponse = EvaluationDecisionResponseSchema.parse(json);
```

## What is exported

Every schema is exported with its inferred type under the same name without the `Schema` suffix.

| Schema | Describes |
| --- | --- |
| `EvaluateTransactionRequestSchema` | Body of `POST /v1/evaluate-and-sign` |
| `EvaluationDecisionResponseSchema` | The decision: approved with a signature, or rejected with a code and guidance |
| `PolicyConfigSchema`, `SavePolicyRequestSchema`, `PolicyResponseSchema` | Spending policies |
| `AuditLogEntrySchema`, `LedgerResponseSchema` | `GET /v1/ledger` |
| `FirewallErrorCodeSchema` (and `FirewallErrorCode`) | The six rejection codes |
| `SimulationResultSchema`, `RiskAssessmentSchema` | Results of the simulation and AI risk layers |
| `PaymentRequiredResponseSchema`, `PaymentRequirementsSchema` | The x402 v1 body of an HTTP 402 |
| `AddressSchema`, `HexSchema`, `ChainIdSchema`, `WeiAmountSchema`, `UsdAmountSchema` | Primitives |

Object schemas are strict: unknown keys are rejected. Token amounts in wei are decimal strings, never JavaScript numbers.

## Rejection codes

`MAX_TX_EXCEEDED`, `CAP_EXCEEDED`, `DESTINATION_NOT_ALLOWED`, `SIMULATION_FAILED`, `HIGH_RISK_CALLDATA`, `SERVICE_UNAVAILABLE_FAIL_CLOSED`.

## License

MIT
