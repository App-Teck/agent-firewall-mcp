import type { AuditLogEntry, PolicyConfig } from "@appteck/shared";

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

/** An agent's remaining spending room, estimated from its audit ledger. */
export interface BudgetEstimate {
  readonly maxTxUsd: number;
  readonly spentThisHourUsd: number;
  readonly remainingHourlyCapUsd: number;
  readonly spentTodayUsd: number;
  readonly remainingDailyCapUsd: number;
  /** Largest single transaction that fits every limit right now. */
  readonly maxSpendableNowUsd: number;
  /** Seconds until the cooldown allows the next transaction; 0 when clear. */
  readonly cooldownRemainingSeconds: number;
  /** When the current hourly and daily windows reset (ISO-8601, UTC). */
  readonly hourlyWindowResetsAt: string;
  readonly dailyWindowResetsAt: string;
  /**
   * `false` when the ledger page was full and may not cover the whole day, in
   * which case spend is under-counted and the remaining caps are optimistic.
   */
  readonly complete: boolean;
}

/**
 * Derives remaining caps from approved ledger entries, using the same fixed
 * UTC hour and day windows the firewall enforces. It is an estimate: the
 * firewall's own counters are authoritative and are only consulted when a
 * transaction is actually evaluated.
 */
export class BudgetCalculator {
  public estimate(
    config: Readonly<PolicyConfig>,
    entries: readonly AuditLogEntry[],
    now: Date,
    pageLimit: number,
  ): BudgetEstimate {
    const nowMs = now.getTime();
    const hourStart = Math.floor(nowMs / HOUR_MS) * HOUR_MS;
    const dayStart = Math.floor(nowMs / DAY_MS) * DAY_MS;

    let spentThisHourUsd = 0;
    let spentTodayUsd = 0;
    let lastApprovedMs: number | null = null;
    let oldestMs = Number.POSITIVE_INFINITY;

    for (const entry of entries) {
      const createdMs = Date.parse(entry.createdAt);
      oldestMs = Math.min(oldestMs, createdMs);
      if (!entry.approved) {
        continue;
      }
      if (createdMs >= dayStart) {
        spentTodayUsd += entry.amountUsd;
      }
      if (createdMs >= hourStart) {
        spentThisHourUsd += entry.amountUsd;
      }
      lastApprovedMs = Math.max(lastApprovedMs ?? 0, createdMs);
    }

    const remainingHourlyCapUsd = Math.max(0, config.hourlyCapUsd - spentThisHourUsd);
    const remainingDailyCapUsd = Math.max(0, config.dailyCapUsd - spentTodayUsd);
    const cooldownEndsMs =
      lastApprovedMs === null ? 0 : lastApprovedMs + config.cooldownSeconds * 1000;

    return {
      maxTxUsd: config.maxTxUsd,
      spentThisHourUsd: BudgetCalculator.round(spentThisHourUsd),
      remainingHourlyCapUsd: BudgetCalculator.round(remainingHourlyCapUsd),
      spentTodayUsd: BudgetCalculator.round(spentTodayUsd),
      remainingDailyCapUsd: BudgetCalculator.round(remainingDailyCapUsd),
      maxSpendableNowUsd: BudgetCalculator.round(
        Math.min(config.maxTxUsd, remainingHourlyCapUsd, remainingDailyCapUsd),
      ),
      cooldownRemainingSeconds: Math.max(0, Math.ceil((cooldownEndsMs - nowMs) / 1000)),
      hourlyWindowResetsAt: new Date(hourStart + HOUR_MS).toISOString(),
      dailyWindowResetsAt: new Date(dayStart + DAY_MS).toISOString(),
      // A full page whose oldest entry is still inside today may be cut short.
      complete: !(entries.length >= pageLimit && oldestMs >= dayStart),
    };
  }

  /** Amounts are micro-USD precise; rounding hides float noise from sums. */
  private static round(usd: number): number {
    return Math.round(usd * 1_000_000) / 1_000_000;
  }
}
