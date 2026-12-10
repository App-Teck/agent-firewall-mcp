import { describe, expect, it } from "vitest";

import { EvaluationDecisionResponseSchema } from "./decision.js";

const approved = {
  approved: true,
  decisionId: "dec_01",
  signedPayload: "0xabcdef",
  remainingHourlyCapUsd: 150,
};

const rejected = {
  approved: false,
  decisionId: "dec_02",
  rejectionCode: "CAP_EXCEEDED",
  reason: "Hourly cap of 200 USD reached",
  remainingHourlyCapUsd: 0,
  suggestedAction: "Wait for the hourly window to reset.",
};

const parses = (value: unknown): boolean =>
  EvaluationDecisionResponseSchema.safeParse(value).success;

describe("EvaluationDecisionResponseSchema", () => {
  it("accepts an approval unchanged", () => {
    expect(EvaluationDecisionResponseSchema.parse(approved)).toEqual(approved);
  });

  it("accepts a minimal approval without a signed payload", () => {
    expect(parses({ approved: true, decisionId: "dec_03" })).toBe(true);
  });

  it("accepts a rejection unchanged", () => {
    expect(EvaluationDecisionResponseSchema.parse(rejected)).toEqual(rejected);
  });

  it("accepts a minimal rejection with only code and reason", () => {
    expect(
      parses({
        approved: false,
        decisionId: "dec_04",
        rejectionCode: "SERVICE_UNAVAILABLE_FAIL_CLOSED",
        reason: "Redis unavailable",
      }),
    ).toBe(true);
  });

  it("requires approved and decisionId", () => {
    expect(parses({ decisionId: "dec_05" })).toBe(false);
    expect(parses({ approved: true })).toBe(false);
    expect(parses({ approved: true, decisionId: "" })).toBe(false);
    expect(parses({ approved: "true", decisionId: "dec_05" })).toBe(false);
  });

  it("rejects a rejection missing its code or reason", () => {
    const { rejectionCode: _code, ...noCode } = rejected;
    const { reason: _reason, ...noReason } = rejected;
    expect(parses(noCode)).toBe(false);
    expect(parses(noReason)).toBe(false);
  });

  it("rejects a rejection that carries a signed payload", () => {
    expect(parses({ ...rejected, signedPayload: "0xabcdef" })).toBe(false);
  });

  it("accepts an approval with the signer and expiry of its signature", () => {
    const signed = {
      ...approved,
      signerAddress: "0x1111111111111111111111111111111111111111",
      expiresAt: "2026-01-15T10:25:00.000Z",
    };
    expect(EvaluationDecisionResponseSchema.parse(signed)).toEqual(signed);
  });

  it.each([
    ["signerAddress", { signerAddress: "0x1111111111111111111111111111111111111111" }],
    ["expiresAt", { expiresAt: "2026-01-15T10:25:00.000Z" }],
  ])("rejects a rejection that carries %s", (_label, extra) => {
    expect(parses({ ...rejected, ...extra })).toBe(false);
  });

  it("rejects a malformed signer address or expiry", () => {
    expect(parses({ ...approved, signerAddress: "0x12" })).toBe(false);
    expect(parses({ ...approved, expiresAt: "tomorrow" })).toBe(false);
  });

  it("rejects an approval that carries rejection fields", () => {
    expect(parses({ ...approved, rejectionCode: "CAP_EXCEEDED" })).toBe(false);
    expect(parses({ ...approved, reason: "but why" })).toBe(false);
  });

  it.each([
    ["an unknown rejectionCode", { rejectionCode: "NOPE" }],
    ["an empty reason", { reason: "" }],
    ["a negative remaining cap", { remainingHourlyCapUsd: -1 }],
    ["a string remaining cap", { remainingHourlyCapUsd: "0" }],
    ["an empty suggestedAction", { suggestedAction: "" }],
    ["an unknown key", { verdict: "DENY" }],
  ])("rejects %s", (_label, override) => {
    expect(parses({ ...rejected, ...override })).toBe(false);
  });

  it("rejects a non-hex signed payload", () => {
    expect(parses({ ...approved, signedPayload: "signed" })).toBe(false);
  });
});
