import { z } from "zod";

import { FirewallErrorCodeSchema } from "./error.js";
import { PolicyConfigSchema } from "./policy.js";
import { AddressSchema, IsoTimestampSchema, WeiAmountSchema } from "./primitives.js";

/** One audited firewall decision, as returned by `GET /v1/ledger`. */
export const AuditLogEntrySchema = z
  .object({
    id: z.string().min(1),
    decisionId: z.string().min(1),
    orgId: z.string().min(1),
    agentId: z.string().min(1),
    chainId: z.number().int().positive(),
    walletAddress: AddressSchema,
    toAddress: AddressSchema,
    amountUsd: z.number().finite().nonnegative(),
    approved: z.boolean(),
    rejectionCode: FirewallErrorCodeSchema.nullable(),
    reason: z.string().nullable(),
    riskScore: z.number().int().min(0).max(100).nullable(),
    txHash: z.string().nullable(),
    /** Settlement reference of the x402 payment for this call; null for API-key calls. */
    paymentTxHash: z.string().nullable(),
    createdAt: IsoTimestampSchema,
  })
  .strict();
export type AuditLogEntry = z.infer<typeof AuditLogEntrySchema>;

/** Response of `GET /v1/ledger`: newest first. */
export const LedgerResponseSchema = z
  .object({ entries: z.array(AuditLogEntrySchema) })
  .strict();
export type LedgerResponse = z.infer<typeof LedgerResponseSchema>;

/** An agent's stored policy, as returned by the `/v1/policies` routes. */
export const PolicyResponseSchema = z
  .object({
    id: z.string().min(1),
    agentId: z.string().min(1),
    name: z.string().min(1),
    config: PolicyConfigSchema,
    isActive: z.boolean(),
    updatedAt: IsoTimestampSchema,
  })
  .strict();
export type PolicyResponse = z.infer<typeof PolicyResponseSchema>;

/** x402 `exact`-scheme payment requirements for one resource. */
export const PaymentRequirementsSchema = z.object({
  scheme: z.literal("exact"),
  network: z.string().min(1),
  /** Price in the asset's smallest unit. */
  maxAmountRequired: WeiAmountSchema,
  resource: z.string().min(1),
  description: z.string(),
  mimeType: z.string(),
  payTo: AddressSchema,
  maxTimeoutSeconds: z.number().int().positive(),
  asset: AddressSchema,
  extra: z.object({ name: z.string().min(1), version: z.string().min(1) }),
});
export type PaymentRequirements = z.infer<typeof PaymentRequirementsSchema>;

/** Body of an HTTP 402 response (x402 protocol, version 1). */
export const PaymentRequiredResponseSchema = z.object({
  x402Version: z.literal(1),
  error: z.string(),
  accepts: z.array(PaymentRequirementsSchema).min(1),
});
export type PaymentRequiredResponse = z.infer<typeof PaymentRequiredResponseSchema>;
