import { z } from "zod";

import { FirewallErrorCodeSchema } from "./error.js";
import { AddressSchema, UsdAmountSchema } from "./primitives.js";

/** Spending policy applied to an agent's transactions. */
export const PolicyConfigSchema = z
  .object({
    maxTxUsd: UsdAmountSchema,
    hourlyCapUsd: UsdAmountSchema,
    dailyCapUsd: UsdAmountSchema,
    allowedDestinations: z.array(AddressSchema),
    allowedTokens: z.array(AddressSchema),
    cooldownSeconds: z.number().int().nonnegative(),
  })
  .strict();
export type PolicyConfig = z.infer<typeof PolicyConfigSchema>;

/** Body of `POST /v1/policies`: creates or replaces an agent's active policy. */
export const SavePolicyRequestSchema = z
  .object({
    agentId: z.string().min(1).max(128),
    name: z.string().min(1).max(200),
    config: PolicyConfigSchema,
  })
  .strict();
export type SavePolicyRequest = z.infer<typeof SavePolicyRequestSchema>;

/** Outcome of a single policy rule: a pass, or a violation with its code and reason. */
export const PolicyRuleResultSchema = z.discriminatedUnion("passed", [
  z.object({ passed: z.literal(true), rule: z.string().min(1) }).strict(),
  z
    .object({
      passed: z.literal(false),
      rule: z.string().min(1),
      code: FirewallErrorCodeSchema,
      reason: z.string().min(1),
    })
    .strict(),
]);
export type PolicyRuleResult = z.infer<typeof PolicyRuleResultSchema>;
