import { describe, expect, it } from "vitest";

import { DecodedFunctionSchema, SimulationResultSchema } from "./simulation.js";

const decodedFunction = {
  name: "transfer",
  args: { to: "0x2222222222222222222222222222222222222222", amount: "1000000" },
};
const valid = {
  safe: true,
  decodedFunction,
  simulatedValueWei: "0",
  warnings: ["Calldata could not be decoded"],
};

describe("DecodedFunctionSchema", () => {
  it("accepts a name with string arguments, including none", () => {
    expect(DecodedFunctionSchema.parse(decodedFunction)).toEqual(decodedFunction);
    expect(DecodedFunctionSchema.safeParse({ name: "pause", args: {} }).success).toBe(true);
  });

  it.each([
    ["an empty name", { name: "", args: {} }],
    ["missing args", { name: "transfer" }],
    ["a numeric argument", { name: "transfer", args: { amount: 1 } }],
    ["a bigint-like object argument", { name: "transfer", args: { amount: { v: "1" } } }],
    ["an unknown key", { name: "transfer", args: {}, selector: "0xa9059cbb" }],
  ])("rejects %s", (_label, value) => {
    expect(DecodedFunctionSchema.safeParse(value).success).toBe(false);
  });
});

describe("SimulationResultSchema", () => {
  it("accepts a full result unchanged", () => {
    expect(SimulationResultSchema.parse(valid)).toEqual(valid);
  });

  it("accepts a result without a decoded function or warnings", () => {
    const minimal = { safe: true, simulatedValueWei: "1000000000000000000", warnings: [] };
    expect(SimulationResultSchema.parse(minimal)).toEqual(minimal);
  });

  it("has no unsafe variant", () => {
    expect(SimulationResultSchema.safeParse({ ...valid, safe: false }).success).toBe(false);
  });

  it.each(["safe", "simulatedValueWei", "warnings"])("requires %s", (field) => {
    const { [field]: _omitted, ...rest } = valid as Record<string, unknown>;
    expect(SimulationResultSchema.safeParse(rest).success).toBe(false);
  });

  it.each([
    ["a numeric value", { simulatedValueWei: 0 }],
    ["a negative value", { simulatedValueWei: "-1" }],
    ["a hex value", { simulatedValueWei: "0x0" }],
    ["an empty warning", { warnings: [""] }],
    ["a non-array warnings field", { warnings: "none" }],
    ["an unknown key", { gasUsed: "21000" }],
  ])("rejects %s", (_label, override) => {
    expect(SimulationResultSchema.safeParse({ ...valid, ...override }).success).toBe(false);
  });
});
