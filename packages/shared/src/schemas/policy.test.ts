import { describe, expect, it } from "vitest";

import {
  PolicyConfigSchema,
  PolicyRuleResultSchema,
  SavePolicyRequestSchema,
} from "./policy.js";

const DEST = "0x2222222222222222222222222222222222222222";
const TOKEN = "0x3333333333333333333333333333333333333333";

const valid = {
  maxTxUsd: 50,
  hourlyCapUsd: 200,
  dailyCapUsd: 1000.5,
  allowedDestinations: [DEST],
  allowedTokens: [TOKEN],
  cooldownSeconds: 30,
};

describe("PolicyConfigSchema", () => {
  it("accepts a valid policy unchanged", () => {
    expect(PolicyConfigSchema.parse(valid)).toEqual(valid);
  });

  it("accepts zero limits and empty allowlists", () => {
    const locked = {
      maxTxUsd: 0,
      hourlyCapUsd: 0,
      dailyCapUsd: 0,
      allowedDestinations: [],
      allowedTokens: [],
      cooldownSeconds: 0,
    };
    expect(PolicyConfigSchema.parse(locked)).toEqual(locked);
  });

  it.each(Object.keys(valid))("requires %s", (field) => {
    const { [field]: _omitted, ...rest } = valid as Record<string, unknown>;
    expect(PolicyConfigSchema.safeParse(rest).success).toBe(false);
  });

  it.each([
    ["a negative maxTxUsd", { maxTxUsd: -1 }],
    ["a string maxTxUsd", { maxTxUsd: "50" }],
    ["an infinite hourlyCapUsd", { hourlyCapUsd: Number.POSITIVE_INFINITY }],
    ["a NaN dailyCapUsd", { dailyCapUsd: Number.NaN }],
    ["a malformed destination", { allowedDestinations: ["0x123"] }],
    ["a malformed token", { allowedTokens: ["usdc"] }],
    ["a non-array allowlist", { allowedDestinations: DEST }],
    ["a negative cooldown", { cooldownSeconds: -1 }],
    ["a fractional cooldown", { cooldownSeconds: 1.5 }],
  ])("rejects %s", (_label, override) => {
    expect(PolicyConfigSchema.safeParse({ ...valid, ...override }).success).toBe(false);
  });

  it("rejects unknown keys", () => {
    expect(PolicyConfigSchema.safeParse({ ...valid, weeklyCapUsd: 1 }).success).toBe(false);
  });
});

describe("PolicyRuleResultSchema", () => {
  const pass = { passed: true, rule: "MaxTxRule" };
  const fail = {
    passed: false,
    rule: "MaxTxRule",
    code: "MAX_TX_EXCEEDED",
    reason: "75 USD exceeds the 50 USD limit",
  };

  it("accepts a pass and a violation", () => {
    expect(PolicyRuleResultSchema.parse(pass)).toEqual(pass);
    expect(PolicyRuleResultSchema.parse(fail)).toEqual(fail);
  });

  it("rejects a violation without a code or reason", () => {
    const { code: _code, ...noCode } = fail;
    const { reason: _reason, ...noReason } = fail;
    expect(PolicyRuleResultSchema.safeParse(noCode).success).toBe(false);
    expect(PolicyRuleResultSchema.safeParse(noReason).success).toBe(false);
  });

  it("rejects a pass that carries violation fields", () => {
    expect(PolicyRuleResultSchema.safeParse({ ...fail, passed: true }).success).toBe(false);
  });

  it("rejects an unknown code, an empty rule and a missing discriminator", () => {
    expect(PolicyRuleResultSchema.safeParse({ ...fail, code: "NOPE" }).success).toBe(false);
    expect(PolicyRuleResultSchema.safeParse({ ...pass, rule: "" }).success).toBe(false);
    expect(PolicyRuleResultSchema.safeParse({ rule: "MaxTxRule" }).success).toBe(false);
  });
});

describe("SavePolicyRequestSchema", () => {
  const request = { agentId: "agent-1", name: "default", config: valid };

  it("accepts a valid request unchanged", () => {
    expect(SavePolicyRequestSchema.parse(request)).toEqual(request);
  });

  it.each([
    ["a missing agentId", { agentId: undefined }],
    ["an empty agentId", { agentId: "" }],
    ["an over-long agentId", { agentId: "a".repeat(129) }],
    ["an empty name", { name: "" }],
    ["an invalid config", { config: { ...valid, maxTxUsd: -1 } }],
    ["an unknown key", { orgId: "someone-else" }],
  ])("rejects %s", (_label, override) => {
    expect(SavePolicyRequestSchema.safeParse({ ...request, ...override }).success).toBe(false);
  });
});
