import { desc } from "drizzle-orm";
import { db } from "@/db";
import { donations, type AppSettingsRow } from "@/db/schema";
import type { DonationGoalDTO, DonationStatsDTO, TopDonorDTO } from "./game";

// ===========================================================================
// donations-stats.ts — donation goal progress and the top-donor leaderboard.
// Pure aggregation over the donations table, so it works the same for
// DonationAlerts webhooks, the simulator, and channel-points-adjacent tips.
// ===========================================================================

const TOP_LIMIT = 5;

export async function donationStats(settings: AppSettingsRow): Promise<DonationStatsDTO> {
  const rows = await db
    .select({
      donorName: donations.donorName,
      amount: donations.amount,
      currency: donations.currency,
      createdAt: donations.createdAt,
    })
    .from(donations)
    .orderBy(desc(donations.createdAt))
    .limit(2000);

  const startedAt = settings.donationGoalStartedAt ?? settings.updatedAt ?? new Date();
  const startedMs = new Date(startedAt).getTime();

  let raised = 0;
  let count = 0;
  for (const row of rows) {
    if (new Date(row.createdAt).getTime() < startedMs) continue;
    if (row.currency !== settings.daCurrency) continue;
    raised += Number(row.amount ?? 0);
    count += 1;
  }

  const target = Number(settings.donationGoalAmount ?? 0);
  const goal: DonationGoalDTO = {
    title: settings.donationGoalTitle || "Цель эфира",
    target,
    raised: Math.round(raised * 100) / 100,
    donations: count,
    percent: target > 0 ? Math.min(100, Math.round((raised / target) * 1000) / 10) : 0,
    startedAt: new Date(startedAt).toISOString(),
  };

  const byDonor = new Map<string, TopDonorDTO>();
  for (const row of rows) {
    if (row.currency !== settings.daCurrency) continue;
    const name = (row.donorName || "Аноним").trim().slice(0, 40);
    const key = name.toLowerCase();
    const current = byDonor.get(key) ?? { name, total: 0, count: 0, currency: row.currency };
    current.total += Number(row.amount ?? 0);
    current.count += 1;
    byDonor.set(key, current);
  }

  const topDonors = Array.from(byDonor.values())
    .sort((a, b) => b.total - a.total)
    .slice(0, TOP_LIMIT)
    .map((d) => ({ ...d, total: Math.round(d.total * 100) / 100 }));

  return { goal, topDonors };
}
