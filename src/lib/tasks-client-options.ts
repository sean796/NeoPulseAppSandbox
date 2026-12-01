/**
 * Client picker options for Manager Tasks (full portfolio + Neo Pulse for product/dev work).
 */

import seedFile from "@/components/integrations/default-properties-seed.json";

export const NEO_PULSE_DEV_SITE_ID = "neo-pulse-internal";
export const NEO_PULSE_DEV_SITE_NAME = "Neo Pulse";

export type TaskClientOption = { id: string; name: string };

type SeedSite = { id?: string; name?: string; siteUrl?: string };

function seedSites(): SeedSite[] {
  const root = seedFile as { sites?: SeedSite[] };
  return Array.isArray(root.sites) ? root.sites : [];
}

/** All portfolio clients (seed + live Integrations), plus Neo Pulse for internal/dev tasks. */
export function buildTaskClientOptions(
  sites: Array<{ id: string; name?: string; siteUrl?: string }>,
): TaskClientOption[] {
  const byId = new Map<string, string>();

  for (const site of seedSites()) {
    const id = String(site.id ?? "").trim();
    if (!id) continue;
    const name = String(site.name ?? "").trim() || String(site.siteUrl ?? "").trim() || id;
    byId.set(id, name);
  }

  for (const site of sites) {
    const id = String(site.id ?? "").trim();
    if (!id) continue;
    const name = String(site.name ?? "").trim() || String(site.siteUrl ?? "").trim() || id;
    byId.set(id, name);
  }

  const rows = [...byId.entries()]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));

  return [{ id: NEO_PULSE_DEV_SITE_ID, name: NEO_PULSE_DEV_SITE_NAME }, ...rows];
}

export function taskClientDisplayName(
  siteId: string | null | undefined,
  options: TaskClientOption[],
): string {
  const id = (siteId ?? "").trim();
  if (!id) return "";
  if (id === NEO_PULSE_DEV_SITE_ID) return NEO_PULSE_DEV_SITE_NAME;
  return options.find((row) => row.id === id)?.name ?? id;
}
