import { z } from "zod";

import { FirewallErrorCodeSchema } from "./error.js";
import {
  AddressSchema,
  HexSchema,
  IsoTimestampSchema,
  UsdAmountSchema,
} from "./primitives.js";

/**
 * The firewall's answer to an `EvaluateTransactionRequest`.
 *
 * Invariants: a rejection (`approved: false`) always carries `rejectionCode`
 * and `reason`; an approval never carries rejection fields, and a rejection
 * never carries a `signedPayload`, `signerAddress` or `expiresAt`.
 */
export const EvaluationDecisionResponseSchema = z
  .object({
    approved: z.boolean(),
    decisionId: z.string().min(1),
    /** EIP-712 signature over the firewall's approval of this transaction. */
    signedPayload: HexSchema.optional(),
    /** Address of the session key that produced `signedPayload`. */
    signerAddress: AddressSchema.optional(),
    /** When the signed approval stops being valid. Part of the signed data. */
    expiresAt: IsoTimestampSchema.optional(),
    rejectionCode: FirewallErrorCodeSchema.optional(),
    reason: z.string().min(1).optional(),
    remainingHourlyCapUsd: UsdAmountSchema.optional(),
    /** Guidance telling the agent how to correct a rejected transaction. */
    suggestedAction: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((decision, ctx) => {
    const issue = (path: string, message: string): void => {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
    };

    if (decision.approved) {
      if (decision.rejectionCode !== undefined) {
        issue("rejectionCode", "An approved decision cannot carry a rejectionCode");
      }
      if (decision.reason !== undefined) {
        issue("reason", "An approved decision cannot carry a rejection reason");
      }
      return;
    }

    if (decision.rejectionCode === undefined) {
      issue("rejectionCode", "A rejected decision requires a rejectionCode");
    }
    if (decision.reason === undefined) {
      issue("reason", "A rejected decision requires a reason");
    }
    for (const field of ["signedPayload", "signerAddress", "expiresAt"] as const) {
      if (decision[field] !== undefined) {
        issue(field, `A rejected decision cannot carry ${field}`);
      }
    }
  });
export type EvaluationDecisionResponse = z.infer<
  typeof EvaluationDecisionResponseSchema
>;
