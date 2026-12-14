import type { WordPressSite } from "@/components/integrations/types";

/** Shared Properties roster: every stored client with a URL, including disabled sites. */
export function sharedRosterSites(sites: WordPressSite[]): WordPressSite[] {
  return sites.filter((site) => Boolean(site.siteUrl?.trim()));
}
