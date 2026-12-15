import { useCallback, useEffect, useRef, useState } from "react";
import type { OverviewRow } from "@/components/overview/overview-meta-row-types";
import { overviewDateModifierTodayIso } from "@/lib/overview/overview-bulk-seo-payload-item";
import { normalizePageUrlKey } from "@/lib/sitemap-optimizer/normalize-page-url";
import {
  consumeOverviewAutoSeoRestartIntent,
  OVERVIEW_TASK_RESTORE_EVENT,
  type OverviewAutoSeoRestartIntent,
  type OverviewTaskRestoreIntent,
} from "@/lib/task-manager/overview-restore";

/**
 * Applies Restart Auto SEO restore: select today's dateModifier rows (or explicit URLs),
 * then start Auto SEO once selection is in scope.
 */
export function useOverviewAutoSeoRestart({
  rows,
  selectedCount,
  replaceSelectedUrlKeys,
  handleOptimizeAll,
  enabled,
}: {
  rows: readonly OverviewRow[];
  selectedCount: number;
  replaceSelectedUrlKeys: (urls: readonly string[]) => void;
  handleOptimizeAll: (opts?: { scopeUrlKeys?: ReadonlySet<string> }) => void | Promise<void>;
  enabled: boolean;
}) {
  const [autoStartArmed, setAutoStartArmed] = useState(false);
  const pendingRef = useRef<OverviewAutoSeoRestartIntent | null>(null);
  const appliedSelectionRef = useRef(false);

  const queuePending = useCallback(
    (intent: OverviewAutoSeoRestartIntent | null) => {
      if (!enabled || !intent) return;
      if (!intent.selectDateModifierToday && !intent.selectUrls?.length && !intent.autoStartAutoSeo) {
        return;
      }
      pendingRef.current = intent;
      appliedSelectionRef.current = false;
      setAutoStartArmed(false);
    },
    [enabled],
  );

  useEffect(() => {
    if (!enabled) return;
    queuePending(consumeOverviewAutoSeoRestartIntent());
    const onRestore = (event: Event) => {
      const detail = (event as CustomEvent<OverviewTaskRestoreIntent>).detail;
      queuePending(
        detail
          ? {
              selectUrls: detail.selectUrls,
              selectDateModifierToday: detail.selectDateModifierToday,
              autoStartAutoSeo: detail.autoStartAutoSeo,
            }
          : null,
      );
    };
    window.addEventListener(OVERVIEW_TASK_RESTORE_EVENT, onRestore as EventListener);
    return () => {
      window.removeEventListener(OVERVIEW_TASK_RESTORE_EVENT, onRestore as EventListener);
    };
  }, [enabled, queuePending]);

  useEffect(() => {
    if (!enabled) return;
    const pending = pendingRef.current;
    if (!pending || appliedSelectionRef.current) return;
    if (rows.length === 0) return;

    const today = overviewDateModifierTodayIso();
    const byKey = new Map<string, string>();
    const addUrl = (url: string) => {
      const trimmed = url.trim();
      const key = normalizePageUrlKey(trimmed);
      if (trimmed && key) byKey.set(key, trimmed);
    };
    if (pending.selectDateModifierToday) {
      for (const row of rows) {
        if ((row.dateModifier ?? "").trim() === today) addUrl(row.url);
      }
    }
    if (pending.selectUrls?.length) {
      const want = new Set(
        pending.selectUrls.map((url) => normalizePageUrlKey(url)).filter(Boolean),
      );
      for (const row of rows) {
        if (want.has(normalizePageUrlKey(row.url))) addUrl(row.url);
      }
      for (const url of pending.selectUrls) addUrl(url);
    }
    const urls = [...byKey.values()];

    appliedSelectionRef.current = true;
    pendingRef.current = null;

    if (urls.length > 0) {
      replaceSelectedUrlKeys(urls);
    }

    if (pending.autoStartAutoSeo) {
      if (urls.length === 0 && !pending.selectUrls?.length && !pending.selectDateModifierToday) {
        void handleOptimizeAll();
        return;
      }
      if (urls.length > 0) {
        setAutoStartArmed(true);
      }
    }
  }, [enabled, rows, replaceSelectedUrlKeys, handleOptimizeAll]);

  useEffect(() => {
    if (!enabled || !autoStartArmed) return;
    if (selectedCount <= 0) return;
    setAutoStartArmed(false);
    void handleOptimizeAll();
  }, [enabled, autoStartArmed, selectedCount, handleOptimizeAll]);
}
