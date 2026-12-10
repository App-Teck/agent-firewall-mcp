import { z } from "zod";

/** Stable, machine-readable reasons a transaction is rejected. */
export const FirewallErrorCodeSchema = z.enum([
  "MAX_TX_EXCEEDED",
  "CAP_EXCEEDED",
  "DESTINATION_NOT_ALLOWED",
  "SIMULATION_FAILED",
  "HIGH_RISK_CALLDATA",
  "SERVICE_UNAVAILABLE_FAIL_CLOSED",
]);

/** Enum-style accessor: `FirewallErrorCode.CAP_EXCEEDED`. */
export const FirewallErrorCode = FirewallErrorCodeSchema.enum;
export type FirewallErrorCode = z.infer<typeof FirewallErrorCodeSchema>;

/** Structured JSON reason carried by every rejection. */
export const FirewallErrorBodySchema = z
  .object({
    rejectionCode: FirewallErrorCodeSchema,
    reason: z.string().min(1),
    /** Guidance telling the agent how to correct the transaction. */
    suggestedAction: z.string().min(1),
  })
  .strict();
export type FirewallErrorBody = z.infer<typeof FirewallErrorBodySchema>;
