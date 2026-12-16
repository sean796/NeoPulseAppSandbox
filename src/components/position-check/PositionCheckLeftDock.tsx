import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import {
  StudioLeftDock,
  type StudioLeftDockItem,
} from "@/components/overview/studio/StudioLeftDock";
import { Field } from "@/ui";
import { cn } from "@/lib/utils";
import { wordpressSiteMenuDisplayName } from "@/lib/wordpress-site-display-name";
import type { WordPressSite } from "@/components/integrations/types";
import { STUDIO_DOCK_ROW4_COUNT_CLASS } from "@/components/overview/studio/StudioLeftDockFrame";

export type PositionCheckLeftDockProps = {
  sites: WordPressSite[];
  activeSiteId: string | null;
  onSelectSite: (siteId: string) => void;
};

export function PositionCheckLeftDock({
  sites,
  activeSiteId,
  onSelectSite,
}: PositionCheckLeftDockProps) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return sites;
    return sites.filter((site) => {
      const name = wordpressSiteMenuDisplayName(site).toLowerCase();
      const url = (site.siteUrl ?? "").toLowerCase();
      return name.includes(q) || url.includes(q) || site.id.toLowerCase().includes(q);
    });
  }, [sites, query]);

  const items = useMemo((): StudioLeftDockItem[] => {
    return filtered.map((site) => {
      const label = wordpressSiteMenuDisplayName(site);
      const active = site.id === activeSiteId;
      return {
        kind: "standard",
        id: site.id,
        selected: active,
        checked: active,
        onToggleChecked: () => onSelectSite(site.id),
        checkboxAriaLabel: `Select ${label}`,
        onSelect: () => onSelectSite(site.id),
        children: (
          <div className="flex min-w-0 flex-1 flex-col items-start gap-1 text-left">
            <span
              className={cn(
                "text-base font-medium leading-snug",
                active ? "text-primary" : "text-white group-hover:text-primary/90",
              )}
            >
              {label}
            </span>
            <span className="w-full truncate text-base text-muted-foreground">
              {site.siteUrl || site.id}
            </span>
          </div>
        ),
      };
    });
  }, [filtered, activeSiteId, onSelectSite]);

  return (
    <StudioLeftDock
      ariaLabel="Sites"
      listAriaLabel="Site list"
      widthStorageKey="neo-pulse:position-check-left-dock-width:v1"
      items={items}
      emptyContent={
        <p className="px-3 py-3 text-base text-muted-foreground">
          {sites.length === 0 ? "No Integrations sites." : "No sites match."}
        </p>
      }
      row1={<span className="sr-only">Sites</span>}
      row2={
        <div className="relative flex w-full items-center">
          <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-zinc-400" aria-hidden />
          <Field
            size="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${sites.length} sites…`}
            aria-label="Search sites"
          />
        </div>
      }
      row3={null}
      row4={
        <div className="flex w-full min-w-0 items-center">
          <span className={cn(STUDIO_DOCK_ROW4_COUNT_CLASS, "text-base")}>
            {filtered.length} items
          </span>
        </div>
      }
    />
  );
}
