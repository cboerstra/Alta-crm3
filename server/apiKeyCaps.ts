// Spending caps for API keys. A key may carry a per-campaign daily limit and a
// limit on the combined daily budget of the campaigns it created that are running.

export type BudgetLike = {
  dailyBudget?: string | number | null;
  lifetimeBudget?: string | number | null;
  startDate?: Date | string | null;
  endDate?: Date | string | null;
};

const DAY_MS = 86_400_000;
const EPSILON = 0.000001;

/** What a campaign spends per day at most: its daily budget, or its lifetime budget spread over its days. */
export function dailyEquivalent(b: BudgetLike, now = new Date()): number {
  const daily = Number(b.dailyBudget ?? 0);
  if (daily > 0) return daily;
  const lifetime = Number(b.lifetimeBudget ?? 0);
  if (!(lifetime > 0)) return 0;
  const start = b.startDate ? new Date(b.startDate) : now;
  const from = start.getTime() > now.getTime() ? start : now;
  const end = b.endDate ? new Date(b.endDate) : null;
  // No end date: a lifetime budget could all go in one day.
  if (!end) return lifetime;
  const days = Math.max(1, Math.ceil((end.getTime() - from.getTime()) / DAY_MS));
  return lifetime / days;
}

const usd = (n: number) => `$${n.toFixed(2).replace(/\.00$/, "")}`;

/** Why this budget is over the key's per-campaign limit, or null when it fits. */
export function perCampaignCapError(maxDailyBudget: string | number | null | undefined, b: BudgetLike): string | null {
  const max = maxDailyBudget == null ? null : Number(maxDailyBudget);
  if (max == null || !(max > 0)) return null;
  const perDay = dailyEquivalent(b);
  if (perDay <= max + EPSILON) return null;
  return `This key may spend at most ${usd(max)} a day per campaign; this budget works out to ${usd(perDay)} a day.`;
}

/** Why starting this campaign would push the key's running campaigns over its combined limit, or null. */
export function totalCapError(
  maxTotalDailyBudget: string | number | null | undefined,
  running: BudgetLike[],
  starting: BudgetLike,
): string | null {
  const max = maxTotalDailyBudget == null ? null : Number(maxTotalDailyBudget);
  if (max == null || !(max > 0)) return null;
  const current = running.reduce((sum, c) => sum + dailyEquivalent(c), 0);
  const total = current + dailyEquivalent(starting);
  if (total <= max + EPSILON) return null;
  return `This key's running campaigns may spend at most ${usd(max)} a day together; starting this one makes ${usd(total)} (${usd(current)} already running).`;
}
