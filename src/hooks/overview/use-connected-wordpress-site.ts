import { useMemo } from "react";
import type { WordPressSite } from "@/components/integrations/types";
import { getStoredSites } from "@/components/integrations/storage";
import { sharedRosterSites } from "@/lib/integrations/shared-roster-sites";

/**
 * Returns the currently connected WordPress site for the Overview tab
 * from the shared roster.
 */
export function useConnectedWordPressSite(): WordPressSite | null {
  const site = useMemo(() => {
    try {
      const sites = getStoredSites();
      if (!sites.length) return null;
      return sharedRosterSites(sites)[0] ?? sites[0];
    } catch {
      return null;
    }
  }, []);

  return site ?? null;
}

