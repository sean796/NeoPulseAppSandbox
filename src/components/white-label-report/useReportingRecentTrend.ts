import { useEffect, useMemo, useState } from "react";
import {
  computeRecentTrendFingerprint,
  getOrGenerateReportingRecentTrend,
  readCachedReportingRecentTrend,
  recentTrendBySiteId,
  type ReportingRecentTrend,
  type ReportingRecentTrendSite,
} from "@/lib/reporting/reporting-recent-trend";
import type { WeeklySummaryMetrics } from "@/lib/task-summary-email/task-summary-email-metrics";

export function useReportingRecentTrend(metrics: WeeklySummaryMetrics | null): {
  bySiteId: Map<string, ReportingRecentTrendSite>;
  unavailable: boolean;
} {
  const fingerprint = useMemo(
    () => (metrics ? computeRecentTrendFingerprint(metrics) : ""),
    [metrics],
  );
  const [trend, setTrend] = useState<ReportingRecentTrend | null>(() => {
    if (!metrics) return null;
    return readCachedReportingRecentTrend(computeRecentTrendFingerprint(metrics))?.trend ?? null;
  });
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (!metrics || !fingerprint) {
      setTrend(null);
      setUnavailable(false);
      return;
    }
    const cached = readCachedReportingRecentTrend(fingerprint);
    if (cached) {
      setTrend(cached.trend);
      setUnavailable(false);
      return;
    }
    let cancelled = false;
    setUnavailable(false);
    getOrGenerateReportingRecentTrend({ metrics })
      .then((result) => {
        if (cancelled) return;
        setTrend(result.trend);
        setUnavailable(false);
      })
      .catch(() => {
        if (cancelled) return;
        setTrend(null);
        setUnavailable(true);
      });
    return () => {
      cancelled = true;
    };
  }, [metrics, fingerprint]);

  return {
    bySiteId: recentTrendBySiteId(trend),
    unavailable,
  };
}
