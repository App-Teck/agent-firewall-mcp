import { z } from "zod";

import { WeiAmountSchema } from "./primitives.js";

/** A decoded contract call. Argument values are rendered as strings. */
export const DecodedFunctionSchema = z
  .object({
    name: z.string().min(1),
    args: z.record(z.string()),
  })
  .strict();
export type DecodedFunction = z.infer<typeof DecodedFunctionSchema>;

/**
 * Result of a simulation that found the transaction safe to proceed.
 *
 * There is no `safe: false` variant: an unsafe, reverting or unsimulatable
 * transaction is reported by throwing a `FirewallError`, never by a result.
 */
export const SimulationResultSchema = z
  .object({
    safe: z.literal(true),
    /** Present when the calldata matched a known function. */
    decodedFunction: DecodedFunctionSchema.optional(),
    /** Native-asset value sent with the simulated call, in wei. */
    simulatedValueWei: WeiAmountSchema,
    /** Non-blocking observations for the risk analyzer and the audit trail. */
    warnings: z.array(z.string().min(1)),
  })
  .strict();
export type SimulationResult = z.infer<typeof SimulationResultSchema>;
