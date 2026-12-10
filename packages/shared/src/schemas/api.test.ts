import { describe, expect, it } from "vitest";

import {
  AuditLogEntrySchema,
  LedgerResponseSchema,
  PaymentRequiredResponseSchema,
  PolicyResponseSchema,
} from "./api.js";

const WALLET = "0x1111111111111111111111111111111111111111";
const TO = "0x2222222222222222222222222222222222222222";

const entry = {
  id: "8c3f0c0e-3a55-4f8a-9c4e-2f0b9a1d7e11",
  decisionId: "dec_1",
  orgId: "7b0c1d9e-1f65-4c0e-9f0a-6d0b7f2a1c11",
  agentId: "agent-1",
  chainId: 8453,
  walletAddress: WALLET,
  toAddress: TO,
  amountUsd: 25,
  approved: true,
  rejectionCode: null,
  reason: null,
  riskScore: 5,
  txHash: null,
  paymentTxHash: null,
  createdAt: "2026-01-15T10:20:01.000Z",
};

const policy = {
  id: "p1",
  agentId: "agent-1",
  name: "default",
  config: {
    maxTxUsd: 50,
    hourlyCapUsd: 200,
    dailyCapUsd: 1000,
    allowedDestinations: [TO],
    allowedTokens: [],
    cooldownSeconds: 0,
  },
  isActive: true,
  updatedAt: "2026-01-15T10:20:01.000Z",
};

const paymentRequired = {
  x402Version: 1,
  error: "Provide a valid x-api-key header or an X-PAYMENT header.",
  accepts: [
    {
      scheme: "exact",
      network: "base",
      maxAmountRequired: "10000",
      resource: "https://api.example.invalid/v1/evaluate-and-sign",
      description: "Agent Firewall API call",
      mimeType: "application/json",
      payTo: WALLET,
      maxTimeoutSeconds: 60,
      asset: TO,
      extra: { name: "USD Coin", version: "2" },
    },
  ],
};

describe("AuditLogEntrySchema", () => {
  it("accepts an approved and a rejected entry", () => {
    expect(AuditLogEntrySchema.parse(entry)).toEqual(entry);
    const rejected = {
      ...entry,
      approved: false,
      rejectionCode: "CAP_EXCEEDED",
      reason: "Hourly cap reached",
      riskScore: null,
    };
    expect(AuditLogEntrySchema.parse(rejected)).toEqual(rejected);
  });

  it.each(Object.keys(entry))("requires %s", (field) => {
    const { [field]: _omitted, ...rest } = entry as Record<string, unknown>;
    expect(AuditLogEntrySchema.safeParse(rest).success).toBe(false);
  });

  it.each([
    ["an unknown rejection code", { rejectionCode: "NOPE" }],
    ["a Date instead of an ISO string", { createdAt: new Date() }],
    ["a string amount", { amountUsd: "25" }],
    ["a malformed address", { toAddress: "0x1" }],
    ["an unknown key", { secret: "x" }],
  ])("rejects %s", (_label, override) => {
    expect(AuditLogEntrySchema.safeParse({ ...entry, ...override }).success).toBe(false);
  });
});

describe("LedgerResponseSchema", () => {
  it("accepts an empty and a populated ledger", () => {
    expect(LedgerResponseSchema.parse({ entries: [] })).toEqual({ entries: [] });
    expect(LedgerResponseSchema.parse({ entries: [entry] })).toEqual({ entries: [entry] });
  });

  it("rejects a missing or malformed entries array", () => {
    expect(LedgerResponseSchema.safeParse({}).success).toBe(false);
    expect(LedgerResponseSchema.safeParse({ entries: [{}] }).success).toBe(false);
  });
});

describe("PolicyResponseSchema", () => {
  it("accepts a stored policy", () => {
    expect(PolicyResponseSchema.parse(policy)).toEqual(policy);
  });

  it("rejects an invalid config or a missing field", () => {
    const { name: _name, ...noName } = policy;
    expect(PolicyResponseSchema.safeParse(noName).success).toBe(false);
    expect(
      PolicyResponseSchema.safeParse({ ...policy, config: { ...policy.config, maxTxUsd: -1 } }).success,
    ).toBe(false);
  });
});

describe("PaymentRequiredResponseSchema", () => {
  it("accepts an x402 version 1 response", () => {
    expect(PaymentRequiredResponseSchema.parse(paymentRequired)).toEqual(paymentRequired);
  });

  it("tolerates additional fields a newer server might add", () => {
    const extended = { ...paymentRequired, hint: "new" };
    expect(PaymentRequiredResponseSchema.safeParse(extended).success).toBe(true);
  });

  it.each([
    ["another protocol version", { x402Version: 2 }],
    ["no payment options", { accepts: [] }],
    ["a non-exact scheme", { accepts: [{ ...paymentRequired.accepts[0], scheme: "upto" }] }],
    ["a non-numeric amount", { accepts: [{ ...paymentRequired.accepts[0], maxAmountRequired: "0.01" }] }],
  ])("rejects %s", (_label, override) => {
    expect(PaymentRequiredResponseSchema.safeParse({ ...paymentRequired, ...override }).success).toBe(false);
  });
});
