import { describe, expect, it } from "vitest";

import { EvaluateTransactionRequestSchema } from "./transaction.js";

const WALLET = "0x1111111111111111111111111111111111111111";
const TO = "0x2222222222222222222222222222222222222222";
const TOKEN = "0x3333333333333333333333333333333333333333";

const minimal = { agentId: "agent-1", chainId: 8453, walletAddress: WALLET, to: TO };
const full = {
  ...minimal,
  data: "0xa9059cbb",
  value: "1000000000000000000",
  tokenAddress: TOKEN,
  context: "Pay invoice #42 for API usage",
};

describe("EvaluateTransactionRequestSchema", () => {
  it("accepts a fully specified request unchanged", () => {
    expect(EvaluateTransactionRequestSchema.parse(full)).toEqual(full);
  });

  it("applies defaults for data and value and leaves optionals absent", () => {
    const parsed = EvaluateTransactionRequestSchema.parse(minimal);

    expect(parsed.data).toBe("0x");
    expect(parsed.value).toBe("0");
    expect("tokenAddress" in parsed).toBe(false);
    expect("context" in parsed).toBe(false);
  });

  it.each(["agentId", "chainId", "walletAddress", "to"])("requires %s", (field) => {
    const { [field]: _omitted, ...rest } = minimal as Record<string, unknown>;
    expect(EvaluateTransactionRequestSchema.safeParse(rest).success).toBe(false);
  });

  it.each([
    ["an empty agentId", { agentId: "" }],
    ["an over-long agentId", { agentId: "a".repeat(129) }],
    ["a zero chainId", { chainId: 0 }],
    ["a fractional chainId", { chainId: 1.5 }],
    ["a string chainId", { chainId: "8453" }],
    ["a short walletAddress", { walletAddress: "0x1234" }],
    ["an unprefixed to", { to: "2".repeat(40) }],
    ["non-hex data", { data: "0xzz" }],
    ["a numeric value", { value: 1000 }],
    ["a negative value", { value: "-1" }],
    ["a decimal value", { value: "1.5" }],
    ["a hex value", { value: "0x10" }],
    ["a malformed tokenAddress", { tokenAddress: "0xabc" }],
    ["a null tokenAddress", { tokenAddress: null }],
    ["an empty context", { context: "" }],
    ["an over-long context", { context: "c".repeat(2001) }],
    ["an object context", { context: { intent: "pay" } }],
  ])("rejects %s", (_label, override) => {
    expect(
      EvaluateTransactionRequestSchema.safeParse({ ...full, ...override }).success,
    ).toBe(false);
  });

  it("rejects unknown keys", () => {
    expect(
      EvaluateTransactionRequestSchema.safeParse({ ...full, privateKey: "0xdead" }).success,
    ).toBe(false);
  });

  it("accepts values beyond Number.MAX_SAFE_INTEGER as strings", () => {
    const value = "115792089237316195423570985008687907853269984665640564039457584007913129639935";
    expect(EvaluateTransactionRequestSchema.parse({ ...full, value }).value).toBe(value);
  });
});
