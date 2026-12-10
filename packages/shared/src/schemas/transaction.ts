import { z } from "zod";

import {
  AddressSchema,
  ChainIdSchema,
  HexSchema,
  WeiAmountSchema,
} from "./primitives.js";

/** Transaction an agent intends to send, submitted to the firewall for evaluation. */
export const EvaluateTransactionRequestSchema = z
  .object({
    agentId: z.string().min(1).max(128),
    chainId: ChainIdSchema,
    /** The agent's own wallet (the transaction sender). */
    walletAddress: AddressSchema,
    to: AddressSchema,
    data: HexSchema.default("0x"),
    /** Native-asset value in wei, as a decimal string. */
    value: WeiAmountSchema.default("0"),
    /** ERC-20 token being moved. Omit for native-asset transfers. */
    tokenAddress: AddressSchema.optional(),
    /** The agent's stated intent, used for AI intent and scam scoring. */
    context: z.string().min(1).max(2000).optional(),
  })
  .strict();
export type EvaluateTransactionRequest = z.infer<
  typeof EvaluateTransactionRequestSchema
>;
