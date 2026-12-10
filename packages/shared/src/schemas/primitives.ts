import { z } from "zod";

/** EVM account or contract address: `0x` followed by exactly 40 hex characters. */
export const AddressSchema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/, "Expected a 0x-prefixed 20-byte hex address");
export type Address = z.infer<typeof AddressSchema>;

/** `0x`-prefixed hex string. The empty payload `"0x"` is valid. */
export const HexSchema = z
  .string()
  .regex(/^0x[0-9a-fA-F]*$/, "Expected a 0x-prefixed hex string");
export type Hex = z.infer<typeof HexSchema>;

/** EIP-155 chain id. */
export const ChainIdSchema = z.number().int().positive();
export type ChainId = z.infer<typeof ChainIdSchema>;

/**
 * Non-negative integer amount in wei, as a canonical decimal string.
 * Never a JS number: wei values routinely exceed `Number.MAX_SAFE_INTEGER`.
 */
export const WeiAmountSchema = z
  .string()
  .regex(
    /^(0|[1-9]\d*)$/,
    "Expected a non-negative integer as a decimal string",
  );
export type WeiAmount = z.infer<typeof WeiAmountSchema>;

/** Non-negative, finite US-dollar amount used for policy limits and caps. */
export const UsdAmountSchema = z.number().finite().nonnegative();
export type UsdAmount = z.infer<typeof UsdAmountSchema>;

/** ISO-8601 timestamp (UTC `Z` or explicit offset). */
export const IsoTimestampSchema = z.string().datetime({ offset: true });
export type IsoTimestamp = z.infer<typeof IsoTimestampSchema>;
