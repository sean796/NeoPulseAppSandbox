/**
 * Client picker options for Manager Tasks (full portfolio + Neo Pulse for product/dev work).
 */

export const NEO_PULSE_DEV_SITE_ID = "neo-pulse-internal";
export const NEO_PULSE_DEV_SITE_NAME = "Neo Pulse";

export type TaskClientOption = { id: string; name: string };

/** Credential-free portfolio client labels so Tasks shows all clients before Integrations loads. */
const PORTFOLIO_CLIENT_SEED: readonly TaskClientOption[] = [
  { id: "wp-1791924906059-0", name: "Advance Blinds" },
  { id: "wp-1791924906059-1", name: "Blind Magic" },
  { id: "wp-1791924906059-2", name: "Blinds West" },
  { id: "wp-1791924906059-17", name: "Custom Shades of London" },
  { id: "wp-1791924906059-3", name: "DM Interiors" },
  { id: "wp-1791924906059-4", name: "Elite Shutters & Shadings" },
  { id: "wp-1791924906059-5", name: "In the Shade" },
  { id: "wp-1791924906059-6", name: "Interiors by Laura" },
  { id: "wp-1791924906059-7", name: "KWB" },
  { id: "wp-1791924906059-8", name: "Lindsey Blinds" },
  { id: "wp-1791924906059-9", name: "Neo Digital" },
  { id: "wp-1791924906059-18", name: "Night & Day Decor" },
  { id: "wp-1791924906059-10", name: "Phoenix Painting" },
  { id: "wp-1791924906059-11", name: "Posh Outdoors" },
  { id: "wp-1791924906059-12", name: "Blind Spot" },
  { id: "wp-1791924906059-13", name: "Superior Blinds" },
  { id: "wp-1791924906059-14", name: "Superior Tent Rentals" },
  { id: "wp-1791924906059-15", name: "Tailored Interiors" },
  { id: "wp-1791924906059-16", name: "You Junk It... I Dump It" },
];

/** All portfolio clients (seed + live Integrations), plus Neo Pulse for internal/dev tasks. */
export function buildTaskClientOptions(
  sites: Array<{ id: string; name?: string; siteUrl?: string }>,
): TaskClientOption[] {
  const byId = new Map<string, string>();

  for (const site of PORTFOLIO_CLIENT_SEED) {
    byId.set(site.id, site.name);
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
