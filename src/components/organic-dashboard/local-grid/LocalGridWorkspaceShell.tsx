import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { WordPressSite } from "@/components/integrations/types";
import {
  fetchLocalGridWorkspace,
  saveLocalGridWorkspace,
} from "@/lib/local-grid-studio/local-grid-api";
import type { LocalGridLayoutSnapshot } from "@/lib/local-grid-studio/local-grid-types";
import {
  createFallbackWorkspace,
  parsePersistedWorkspace,
  workspaceStateToDocument,
} from "@/lib/local-grid-studio/local-grid-workspace-persist";
import {
  addPanel,
  removePanel,
  setPanelLayoutLock,
  type LocalGridWorkspacePanel,
} from "@/lib/local-grid-studio/local-grid-workspace-panels";
import { createDefaultPanelsForSite } from "./local-grid-default-panels";
import {
  localGridLocationPlaceKey,
  localGridLocationTabLabel,
} from "./local-grid-panel-helpers";
import { LocalGridLeftDock } from "./LocalGridLeftDock";
import { LocalGridLocationTabBar } from "./LocalGridLocationTabBar";
import { LocalGridPanelRunner } from "./LocalGridPanelRunner";
import type { LocalGridPanelDockSummary } from "./use-local-grid-panel";

export type LocalGridWorkspaceShellProps = {
  sites: WordPressSite[];
  defaultSiteId: string;
  reportError: (message: string) => void;
};

function createPanelId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `panel_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/** One panel per city; prefer panels that already have a saved scan. */
function dedupePanelsByPlace(panels: LocalGridWorkspacePanel[]): LocalGridWorkspacePanel[] {
  const byKey = new Map<string, LocalGridWorkspacePanel>();
  for (const panel of panels) {
    const address = panel.layoutSnapshot?.activeBusiness?.address ?? "";
    const key = localGridLocationPlaceKey(address) || panel.id;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, panel);
      continue;
    }
    const prevScan = prev.layoutSnapshot?.activeScanId?.trim() || "";
    const nextScan = panel.layoutSnapshot?.activeScanId?.trim() || "";
    if (!prevScan && nextScan) {
      byKey.set(key, panel);
    }
  }
  return Array.from(byKey.values());
}

function siteLocationCount(site: WordPressSite | undefined): number {
  const locs =
    site?.locations && site.locations.length > 0
      ? site.locations
      : site?.napInfo?.locations ?? [];
  const keys = new Set(
    locs
      .map((loc) =>
        localGridLocationPlaceKey([loc.address, loc.city, loc.state, loc.zip].filter(Boolean).join(", "), loc.city),
      )
      .filter(Boolean),
  );
  return keys.size;
}

export function LocalGridWorkspaceShell({
  sites,
  defaultSiteId,
  reportError,
}: LocalGridWorkspaceShellProps) {
  const siteById = useMemo(() => {
    const map = new Map<string, WordPressSite>();
    for (const s of sites) {
      map.set(s.id, s);
    }
    return map;
  }, [sites]);

  const [{ panels, activePanelId }, setWorkspace] = useState(() =>
    createFallbackWorkspace(defaultSiteId, createPanelId),
  );
  const [hydrated, setHydrated] = useState(false);
  const [dockSummaries, setDockSummaries] = useState<
    Record<string, LocalGridPanelDockSummary | undefined>
  >({});
  const abortByPanelRef = useRef<Map<string, () => void>>(new Map());
  const snapshotByPanelRef = useRef<Map<string, () => LocalGridLayoutSnapshot>>(new Map());
  const generateByPanelRef = useRef<Map<string, (count: number) => void>>(new Map());
  const [checkedIds, setCheckedIds] = useState<string[]>([]);

  const locationTabs = useMemo(() => {
    return panels.map((panel, index) => {
      const summary = dockSummaries[panel.id];
      const address =
        summary?.locationLabel?.trim() ||
        panel.layoutSnapshot?.activeBusiness?.address?.trim() ||
        "";
      return {
        id: panel.id,
        label: localGridLocationTabLabel({ address, scanIndex: index }),
      };
    });
  }, [panels, dockSummaries]);

  useEffect(() => {
    let cancelled = false;
    setHydrated(false);
    setDockSummaries({});
    setCheckedIds([]);
    void (async () => {
      try {
        const raw = await fetchLocalGridWorkspace(defaultSiteId);
        if (cancelled) return;
        const defaultSite = siteById.get(defaultSiteId);
        const parsed = parsePersistedWorkspace(raw, defaultSiteId, createPanelId);
        const clientPanels = dedupePanelsByPlace(
          parsed?.panels.filter((p) => p.siteId === defaultSiteId) ?? [],
        );
        const usesHardcodedDowntown =
          clientPanels.length > 0 &&
          clientPanels.every((p) => {
            const snap = p.layoutSnapshot;
            return (
              snap != null &&
              Math.abs(snap.centerLat - 53.5461) < 0.0002 &&
              Math.abs(snap.centerLng - -113.4938) < 0.0002
            );
          });
        const expectedLocs = siteLocationCount(defaultSite);
        const needsRebuild =
          clientPanels.length === 0 ||
          usesHardcodedDowntown ||
          (expectedLocs > 0 && clientPanels.length < expectedLocs);

        if (!needsRebuild) {
          const activeOk = clientPanels.some((p) => p.id === parsed!.activePanelId);
          setWorkspace({
            panels: clientPanels,
            activePanelId: activeOk ? parsed!.activePanelId : clientPanels[0]!.id,
          });
        } else {
          const defaults = await createDefaultPanelsForSite(defaultSite, defaultSiteId, createPanelId);
          const scanByPlace = new Map<string, string>();
          for (const panel of clientPanels) {
            const key = localGridLocationPlaceKey(panel.layoutSnapshot?.activeBusiness?.address);
            const scanId = panel.layoutSnapshot?.activeScanId?.trim() || "";
            if (key && scanId) scanByPlace.set(key, scanId);
          }
          const panels = defaults.panels.map((panel) => {
            const key = localGridLocationPlaceKey(panel.layoutSnapshot?.activeBusiness?.address);
            const scanId = key ? scanByPlace.get(key) : undefined;
            if (!scanId || !panel.layoutSnapshot) return panel;
            return {
              ...panel,
              layoutSnapshot: { ...panel.layoutSnapshot, activeScanId: scanId },
            };
          });
          setWorkspace({
            panels,
            activePanelId: panels[0]?.id ?? defaults.activePanelId,
          });
        }
        if (!cancelled) setHydrated(true);
      } catch (err) {
        if (cancelled) return;
        const msg = err instanceof Error ? err.message : String(err);
        reportError(`Local Grid · ${msg}`);
        setWorkspace(createFallbackWorkspace(defaultSiteId, createPanelId));
        setHydrated(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [defaultSiteId, siteById, reportError]);

  const persistWorkspace = useCallback(
    (state: { panels: LocalGridWorkspacePanel[]; activePanelId: string }) => {
      void saveLocalGridWorkspace(workspaceStateToDocument(state), defaultSiteId).then((ok) => {
        if (!ok) {
          reportError("Local Grid · Could not save grid workspace to the server.");
        }
      });
    },
    [defaultSiteId, reportError],
  );

  useEffect(() => {
    if (!hydrated) return;
    persistWorkspace({ panels, activePanelId });
  }, [hydrated, panels, activePanelId, persistWorkspace]);

  const handleDockSummaryChange = useCallback((panelId: string, summary: LocalGridPanelDockSummary) => {
    setDockSummaries((prev) => {
      const cur = prev[panelId];
      if (
        cur &&
        cur.businessLabel === summary.businessLabel &&
        cur.locationLabel === summary.locationLabel &&
        cur.keyword === summary.keyword &&
        cur.scanning === summary.scanning &&
        cur.avgRank === summary.avgRank &&
        cur.lastScanDateLabel === summary.lastScanDateLabel
      ) {
        return prev;
      }
      return { ...prev, [panelId]: summary };
    });
  }, []);

  const handleSaveSnapshot = useCallback((panelId: string, snapshot: LocalGridLayoutSnapshot) => {
    setWorkspace((prev) => ({
      ...prev,
      panels: prev.panels.map((p) =>
        p.id === panelId ? { ...p, layoutSnapshot: snapshot } : p,
      ),
    }));
  }, []);

  const registerAbort = useCallback((panelId: string, abort: () => void) => {
    abortByPanelRef.current.set(panelId, abort);
  }, []);

  const unregisterAbort = useCallback((panelId: string) => {
    abortByPanelRef.current.delete(panelId);
  }, []);

  const registerLayoutSnapshot = useCallback(
    (panelId: string, getter: () => LocalGridLayoutSnapshot) => {
      snapshotByPanelRef.current.set(panelId, getter);
    },
    [],
  );

  const unregisterLayoutSnapshot = useCallback((panelId: string) => {
    snapshotByPanelRef.current.delete(panelId);
  }, []);

  const registerGenerateEntities = useCallback((panelId: string, run: (count: number) => void) => {
    generateByPanelRef.current.set(panelId, run);
  }, []);

  const unregisterGenerateEntities = useCallback((panelId: string) => {
    generateByPanelRef.current.delete(panelId);
  }, []);

  const handleToggleChecked = useCallback((panelId: string) => {
    setCheckedIds((prev) => (prev.includes(panelId) ? prev.filter((id) => id !== panelId) : [...prev, panelId]));
  }, []);

  const handleToggleAllChecked = useCallback(() => {
    setCheckedIds((prev) => (prev.length === panels.length ? [] : panels.map((p) => p.id)));
  }, [panels]);

  const handleSelectPanel = useCallback((panelId: string) => {
    setWorkspace((prev) => ({ ...prev, activePanelId: panelId }));
  }, []);

  const handleAddPanel = useCallback(() => {
    setWorkspace((prev) => addPanel(prev.panels, defaultSiteId, createPanelId));
  }, [defaultSiteId]);

  const handleToggleLayoutLock = useCallback((panelId: string) => {
    setWorkspace((prev) => {
      const panel = prev.panels.find((p) => p.id === panelId);
      if (!panel) return prev;
      const nextLocked = !panel.layoutLocked;
      const snapshot = nextLocked ? snapshotByPanelRef.current.get(panelId)?.() ?? null : null;
      return {
        ...prev,
        panels: setPanelLayoutLock(prev.panels, panelId, nextLocked, snapshot),
      };
    });
  }, []);

  const handleRemovePanel = useCallback(
    (panelId: string) => {
      abortByPanelRef.current.get(panelId)?.();
      abortByPanelRef.current.delete(panelId);
      snapshotByPanelRef.current.delete(panelId);
      setDockSummaries((prev) => {
        const next = { ...prev };
        delete next[panelId];
        return next;
      });
      setWorkspace((prev) => {
        const removed = removePanel(prev.panels, prev.activePanelId, panelId);
        if (!removed) return prev;
        return removed;
      });
    },
    [],
  );

  const renderPanel = (panel: LocalGridWorkspacePanel) => {
    const site = siteById.get(panel.siteId);
    if (!site) {
      return null;
    }
    const isActive = panel.id === activePanelId;
    return (
      <LocalGridPanelRunner
        key={panel.id}
        panelId={panel.id}
        site={site}
        isActive={isActive}
        layoutLocked={panel.layoutLocked}
        persistedLayout={panel.layoutSnapshot ?? null}
        reportError={reportError}
        onDockSummaryChange={handleDockSummaryChange}
        onSaveSnapshot={handleSaveSnapshot}
        registerAbort={registerAbort}
        unregisterAbort={unregisterAbort}
        registerLayoutSnapshot={registerLayoutSnapshot}
        unregisterLayoutSnapshot={unregisterLayoutSnapshot}
        registerGenerateEntities={registerGenerateEntities}
        unregisterGenerateEntities={unregisterGenerateEntities}
      />
    );
  };

  if (!hydrated) {
    return (
      <div className="local-grid-studio-viewport local-grid-studio-with-dock flex min-h-0 flex-1 bg-black" />
    );
  }

  return (
    <div className="local-grid-studio-viewport local-grid-studio-with-dock">
      <LocalGridLeftDock
        panels={panels}
        activePanelId={activePanelId}
        sites={sites}
        dockSummaries={dockSummaries}
        onSelectPanel={handleSelectPanel}
        onAddPanel={handleAddPanel}
        onRemovePanel={handleRemovePanel}
        onToggleLayoutLock={handleToggleLayoutLock}
        checkedIds={checkedIds}
        onToggleChecked={handleToggleChecked}
        onToggleAllChecked={handleToggleAllChecked}
      />
      <div className="local-grid-panel-stack flex min-h-0 min-w-0 flex-1 flex-col">
        <LocalGridLocationTabBar
          tabs={locationTabs}
          activeId={activePanelId}
          onSelect={handleSelectPanel}
        />
        {panels.map((panel) => renderPanel(panel))}
      </div>
    </div>
  );
}
