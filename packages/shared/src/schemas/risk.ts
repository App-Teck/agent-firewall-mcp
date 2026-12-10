import { z } from "zod";

/** Score at or above which a transaction is rejected as high risk. */
export const HIGH_RISK_SCORE_THRESHOLD = 75;

/**
 * Structured verdict of the AI risk analyzer. This is also the exact JSON
 * shape the model is required to return, so it is validated strictly.
 */
export const RiskAssessmentSchema = z
  .object({
    /** 0 (benign) to 100 (certainly malicious). */
    riskScore: z.number().int().min(0).max(100),
    isMalicious: z.boolean(),
    reason: z.string().min(1).max(2000),
    /** How the agent should change the transaction, when there is something to fix. */
    suggestedAction: z.string().min(1).max(2000).optional(),
  })
  .strict();
export type RiskAssessment = z.infer<typeof RiskAssessmentSchema>;
