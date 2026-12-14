import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useWordPressSites } from "@/hooks/use-wordpress-sites";
import { syncActiveWordPressSiteToServer } from "@/components/integrations/storage";
import { sharedRosterSites } from "@/lib/integrations/shared-roster-sites";

import {
  ACTIVE_WP_SITE_STORAGE_KEY,
  ActiveWordPressSiteContext,
} from "./active-wordpress-site-context";

export function ActiveWordPressSiteProvider({ children }: { children: ReactNode }) {
  const { sites } = useWordPressSites();
  const rosterSites = useMemo(() => sharedRosterSites(sites), [sites]);
  const siteIdsKey = rosterSites.map((s) => s.id).join(",");

  const [activeWordPressSiteId, setActiveWordPressSiteIdState] = useState<string | null>(() => {
    try {
      return localStorage.getItem(ACTIVE_WP_SITE_STORAGE_KEY);
    } catch {
      return null;
    }
  });

  const setActiveWordPressSiteId = useCallback((id: string | null) => {
    setActiveWordPressSiteIdState((current) => {
      if (current === id) return current;
      try {
        if (id) localStorage.setItem(ACTIVE_WP_SITE_STORAGE_KEY, id);
        else localStorage.removeItem(ACTIVE_WP_SITE_STORAGE_KEY);
      } catch {
        /* ignore */
      }
      void syncActiveWordPressSiteToServer(id);
      return id;
    });
  }, []);

  useEffect(() => {
    if (sites.length === 0) {
      setActiveWordPressSiteIdState(null);
      try {
        localStorage.removeItem(ACTIVE_WP_SITE_STORAGE_KEY);
      } catch {
        /* ignore */
      }
      return;
    }
    setActiveWordPressSiteIdState((current) => {
      const keep = Boolean(current && sites.some((s) => s.id === current));
      if (keep) return current;
      const fallback = rosterSites[0]?.id ?? sites[0]?.id ?? null;
      if (!fallback || fallback === current) return current;
      try {
        localStorage.setItem(ACTIVE_WP_SITE_STORAGE_KEY, fallback);
      } catch {
        /* ignore */
      }
      void syncActiveWordPressSiteToServer(fallback);
      return fallback;
    });
  }, [sites, rosterSites]);

  const value = useMemo(
    () => ({ activeWordPressSiteId, setActiveWordPressSiteId }),
    [activeWordPressSiteId, setActiveWordPressSiteId],
  );

  return (
    <ActiveWordPressSiteContext.Provider value={value}>{children}</ActiveWordPressSiteContext.Provider>
  );
}
