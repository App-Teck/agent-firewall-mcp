import { describe, expect, it } from "vitest";

import { HIGH_RISK_SCORE_THRESHOLD, RiskAssessmentSchema } from "./risk.js";

const valid = {
  riskScore: 12,
  isMalicious: false,
  reason: "Plain USDC transfer to an allowlisted merchant.",
  suggestedAction: "None needed.",
};

describe("RiskAssessmentSchema", () => {
  it("uses 75 as the high-risk threshold", () => {
    expect(HIGH_RISK_SCORE_THRESHOLD).toBe(75);
  });

  it("accepts a full assessment unchanged", () => {
    expect(RiskAssessmentSchema.parse(valid)).toEqual(valid);
  });

  it("accepts an assessment without a suggested action", () => {
    const { suggestedAction: _omitted, ...minimal } = valid;
    expect(RiskAssessmentSchema.parse(minimal)).toEqual(minimal);
  });

  it.each([0, 100])("accepts the boundary score %d", (riskScore) => {
    expect(RiskAssessmentSchema.safeParse({ ...valid, riskScore }).success).toBe(true);
  });

  it.each(["riskScore", "isMalicious", "reason"])("requires %s", (field) => {
    const { [field]: _omitted, ...rest } = valid as Record<string, unknown>;
    expect(RiskAssessmentSchema.safeParse(rest).success).toBe(false);
  });

  it.each([
    ["a score below 0", { riskScore: -1 }],
    ["a score above 100", { riskScore: 101 }],
    ["a fractional score", { riskScore: 12.5 }],
    ["a string score", { riskScore: "12" }],
    ["a string boolean", { isMalicious: "false" }],
    ["an empty reason", { reason: "" }],
    ["an over-long reason", { reason: "r".repeat(2001) }],
    ["an empty suggested action", { suggestedAction: "" }],
    ["a null suggested action", { suggestedAction: null }],
    ["an unknown key", { approved: true }],
  ])("rejects %s", (_label, override) => {
    expect(RiskAssessmentSchema.safeParse({ ...valid, ...override }).success).toBe(false);
  });
});
