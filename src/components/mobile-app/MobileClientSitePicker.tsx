import { ChevronDown } from "lucide-react";
import { useWordPressSites } from "@/hooks/use-wordpress-sites";
import { useActiveWordPressSite } from "@/contexts/active-wordpress-site-context";
import { sharedRosterSites } from "@/lib/integrations/shared-roster-sites";
import { wordpressSiteMenuDisplayName } from "@/lib/wordpress-site-display-name";

import { cn } from "@/lib/utils";
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/ui";

export function MobileClientSitePicker() {
  const { sites, handleConnectSite } = useWordPressSites();
  const { activeWordPressSiteId, setActiveWordPressSiteId } = useActiveWordPressSite();

  const rosterSites = sharedRosterSites(sites);
  const activeSite = rosterSites.find((site) => site.id === activeWordPressSiteId) ?? rosterSites[0] ?? null;
  const label = activeSite ? wordpressSiteMenuDisplayName(activeSite) : "Select client";

  if (rosterSites.length === 0) {
    return (
      <span className="mobile-client-picker mobile-client-picker--empty text-base text-muted-foreground">
        No clients
      </span>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="quiet"
          aria-label={`Active client: ${label}`}
        >
          <span className="mobile-client-picker__label break-words">{label}</span>
          <ChevronDown className="mobile-client-picker__chevron h-4 w-4 shrink-0" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="mobile-client-picker__menu">
        {rosterSites.map((site) => {
          const selected = site.id === activeSite?.id;
          const siteLabel = wordpressSiteMenuDisplayName(site);
          return (
            <DropdownMenuItem
              key={site.id}
              className={cn("mobile-client-picker__item text-base", selected && "mobile-client-picker__item--selected")}
              onSelect={() => {
                if (selected) return;
                handleConnectSite(site);
                setActiveWordPressSiteId(site.id);
              }}
            >
              <span className="break-words">{siteLabel}</span>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
