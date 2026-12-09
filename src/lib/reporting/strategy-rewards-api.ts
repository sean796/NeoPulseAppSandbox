import { backendApiUrl } from "@/lib/wordpress-api/connection";

export type StrategyRewardRow = {
  strategyType: string;
  netReward: number;
  wins: number;
  losses: number;
  avgDeltaPct: number;
  examples: string[];
};

export type SiteStrategyRewardSummary = {
  siteId: string;
  totalScored: number;
  strategies: StrategyRewardRow[];
};

const STRATEGY_LABELS: Record<string, string> = {
  content_creation: "Content creation",
  page_refresh: "Page refresh",
  internal_linking: "Internal linking",
  comparison_guide: "Comparison guide",
  technical_seo: "Technical SEO",
  local_seo: "Local SEO",
  conversion_cro: "Conversion / CRO",
};

function labelStrategy(type: string): string {
  return STRATEGY_LABELS[type] ?? type.replace(/_/g, " ");
}

function formatRow(row: StrategyRewardRow): string {
  const sign = row.netReward > 0 ? "+" : "";
  const pctSign = row.avgDeltaPct > 0 ? "+" : "";
  const base = `${labelStrategy(row.strategyType)} (net ${sign}${row.netReward}, ${row.wins}W/${row.losses}L, avg ${pctSign}${row.avgDeltaPct}%)`;
  const note = row.examples[0] ? ` - ${row.examples[0]}` : "";
  return `${base}${note}`;
}

export function formatSiteStrategyRewardBlock(
  summary: SiteStrategyRewardSummary | null | undefined,
  siteName?: string,
): string {
  if (!summary || summary.totalScored <= 0 || summary.strategies.length === 0) {
    return "";
  }
  const winners = summary.strategies.filter((s) => s.netReward > 0);
  const underperformers = summary.strategies.filter((s) => s.netReward < 0);
  if (winners.length === 0 && underperformers.length === 0) {
    return "";
  }

  const lines: string[] = [
    siteName
      ? `PROVEN SITE STRATEGY SIGNALS (INTERNAL REWARD MEMORY - ${siteName}):`
      : "PROVEN SITE STRATEGY SIGNALS (INTERNAL REWARD MEMORY):",
  ];
  if (winners.length > 0) {
    lines.push("Prioritize tactics with positive measured impact on this site:");
    for (const w of winners.slice(0, 4)) {
      lines.push(`- [REWARDED] ${formatRow(w)}`);
    }
  }
  if (underperformers.length > 0) {
    lines.push("Avoid repeating tactics that regressed on this site unless you justify a different angle:");
    for (const u of underperformers.slice(0, 3)) {
      lines.push(`- [UNDERPERFORMED] ${formatRow(u)}`);
    }
  }
  return lines.join("\n");
}

export function formatPortfolioStrategyRewardBlock(
  bySite: Record<string, SiteStrategyRewardSummary>,
  siteNames?: Record<string, string>,
): string {
  const blocks: string[] = [];
  for (const [siteId, summary] of Object.entries(bySite)) {
    const block = formatSiteStrategyRewardBlock(summary, siteNames?.[siteId] ?? siteId);
    if (block) blocks.push(block);
  }
  return blocks.join("\n\n");
}

export async function fetchSiteStrategyRewards(
  teamId: number,
  siteId: string,
): Promise<SiteStrategyRewardSummary | null> {
  if (!teamId || !siteId) return null;
  const res = await fetch(
    backendApiUrl(`/api/teams/${teamId}/tasks/strategy-rewards?siteId=${encodeURIComponent(siteId)}`),
    { credentials: "include" },
  );
  if (!res.ok) return null;
  const data = (await res.json()) as { ok?: boolean; summary?: SiteStrategyRewardSummary };
  return data.ok && data.summary ? data.summary : null;
}

export async function fetchPortfolioStrategyRewards(
  teamId: number,
): Promise<Record<string, SiteStrategyRewardSummary>> {
  if (!teamId) return {};
  const res = await fetch(
    backendApiUrl(`/api/teams/${teamId}/tasks/strategy-rewards`),
    { credentials: "include" },
  );
  if (!res.ok) return {};
  const data = (await res.json()) as { ok?: boolean; sites?: Record<string, SiteStrategyRewardSummary> };
  return data.ok && data.sites ? data.sites : {};
}
