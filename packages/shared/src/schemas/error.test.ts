import { describe, expect, it } from "vitest";

import {
  FirewallErrorBodySchema,
  FirewallErrorCode,
  FirewallErrorCodeSchema,
} from "./error.js";

describe("FirewallErrorCodeSchema", () => {
  it("contains exactly the six rejection codes", () => {
    expect(FirewallErrorCodeSchema.options).toEqual([
      "MAX_TX_EXCEEDED",
      "CAP_EXCEEDED",
      "DESTINATION_NOT_ALLOWED",
      "SIMULATION_FAILED",
      "HIGH_RISK_CALLDATA",
      "SERVICE_UNAVAILABLE_FAIL_CLOSED",
    ]);
  });

  it("exposes an enum-style accessor", () => {
    expect(FirewallErrorCode.CAP_EXCEEDED).toBe("CAP_EXCEEDED");
    expect(Object.values(FirewallErrorCode)).toEqual(FirewallErrorCodeSchema.options);
  });

  it.each(["UNKNOWN", "max_tx_exceeded", "", 1, null])("rejects %j", (value) => {
    expect(FirewallErrorCodeSchema.safeParse(value).success).toBe(false);
  });
});

describe("FirewallErrorBodySchema", () => {
  const valid = {
    rejectionCode: "CAP_EXCEEDED",
    reason: "Hourly cap reached",
    suggestedAction: "Wait for the window to reset.",
  };

  it("accepts a complete body", () => {
    expect(FirewallErrorBodySchema.parse(valid)).toEqual(valid);
  });

  it.each(["rejectionCode", "reason", "suggestedAction"])(
    "requires %s",
    (field) => {
      const { [field]: _omitted, ...rest } = valid as Record<string, unknown>;
      expect(FirewallErrorBodySchema.safeParse(rest).success).toBe(false);
    },
  );

  it("rejects an unknown code, empty strings and extra keys", () => {
    expect(FirewallErrorBodySchema.safeParse({ ...valid, rejectionCode: "NOPE" }).success).toBe(false);
    expect(FirewallErrorBodySchema.safeParse({ ...valid, reason: "" }).success).toBe(false);
    expect(FirewallErrorBodySchema.safeParse({ ...valid, stack: "x" }).success).toBe(false);
  });
});
