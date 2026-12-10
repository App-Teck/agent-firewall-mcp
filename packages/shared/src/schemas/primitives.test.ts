import { describe, expect, it } from "vitest";

import {
  AddressSchema,
  ChainIdSchema,
  HexSchema,
  IsoTimestampSchema,
  UsdAmountSchema,
  WeiAmountSchema,
} from "./primitives.js";

describe("AddressSchema", () => {
  it.each([
    "0x1111111111111111111111111111111111111111",
    "0xAbCdEf0123456789aBcDeF0123456789abcdef01",
  ])("accepts %s", (value) => {
    expect(AddressSchema.parse(value)).toBe(value);
  });

  it.each([
    ["missing prefix", "1111111111111111111111111111111111111111"],
    ["too short", "0x111111111111111111111111111111111111111"],
    ["too long", "0x11111111111111111111111111111111111111111"],
    ["non-hex character", "0x111111111111111111111111111111111111111g"],
    ["empty", ""],
    ["number", 0x1111],
    ["null", null],
  ])("rejects %s", (_label, value) => {
    expect(AddressSchema.safeParse(value).success).toBe(false);
  });
});

describe("HexSchema", () => {
  it.each(["0x", "0xa9059cbb", "0xDEADbeef"])("accepts %s", (value) => {
    expect(HexSchema.parse(value)).toBe(value);
  });

  it.each([
    ["missing prefix", "a9059cbb"],
    ["non-hex character", "0xzz"],
    ["empty", ""],
    ["uppercase prefix", "0Xab"],
    ["number", 255],
  ])("rejects %s", (_label, value) => {
    expect(HexSchema.safeParse(value).success).toBe(false);
  });
});

describe("ChainIdSchema", () => {
  it.each([1, 8453, 42161])("accepts %d", (value) => {
    expect(ChainIdSchema.parse(value)).toBe(value);
  });

  it.each([
    ["zero", 0],
    ["negative", -1],
    ["fractional", 1.5],
    ["NaN", Number.NaN],
    ["numeric string", "1"],
  ])("rejects %s", (_label, value) => {
    expect(ChainIdSchema.safeParse(value).success).toBe(false);
  });
});

describe("WeiAmountSchema", () => {
  it.each([
    "0",
    "1",
    "1000000000000000000",
    "115792089237316195423570985008687907853269984665640564039457584007913129639935",
  ])("accepts %s", (value) => {
    expect(WeiAmountSchema.parse(value)).toBe(value);
  });

  it.each([
    ["JS number", 1000],
    ["JS zero", 0],
    ["bigint", 1000n],
    ["negative", "-1"],
    ["decimal", "1.5"],
    ["leading zero", "01"],
    ["exponent notation", "1e18"],
    ["hex", "0x10"],
    ["whitespace", " 1"],
    ["empty", ""],
  ])("rejects %s", (_label, value) => {
    expect(WeiAmountSchema.safeParse(value).success).toBe(false);
  });
});

describe("IsoTimestampSchema", () => {
  it.each([
    "2026-12-09T10:00:00Z",
    "2026-12-09T10:00:00.123Z",
    "2026-12-09T10:00:00+02:00",
  ])("accepts %s", (value) => {
    expect(IsoTimestampSchema.parse(value)).toBe(value);
  });

  it.each([
    ["date only", "2026-12-09"],
    ["no zone", "2026-12-09T10:00:00"],
    ["garbage", "yesterday"],
    ["epoch number", 1_700_000_000],
    ["Date instance", new Date(0)],
  ])("rejects %s", (_label, value) => {
    expect(IsoTimestampSchema.safeParse(value).success).toBe(false);
  });
});

describe("UsdAmountSchema", () => {
  it.each([0, 0.01, 50, 1_000_000.5])("accepts %d", (value) => {
    expect(UsdAmountSchema.parse(value)).toBe(value);
  });

  it.each([-0.01, Number.NaN, Number.POSITIVE_INFINITY, "50", null])(
    "rejects %j",
    (value) => {
      expect(UsdAmountSchema.safeParse(value).success).toBe(false);
    },
  );
});
