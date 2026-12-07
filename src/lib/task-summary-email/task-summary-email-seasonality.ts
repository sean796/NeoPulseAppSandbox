/**
 * Portfolio vertical + region seasonality lookup for the Weekly Summary Email.
 * Maps each client's trade and geography to "Busy season" or "Off season" for a given calendar month.
 */

import type { TaskSummarySeasonLabel } from "@/lib/task-summary-email/task-summary-email-types";

export type ClientSeasonalityProfile = {
  vertical: string;
  region: string;
  /** 1-indexed calendar months (1 = Jan .. 12 = Dec) when local demand is in busy season. */
  busyMonths: readonly number[];
  busyWindowLabel: string;
};

const WINDOW_TREATMENTS_CANADA: ClientSeasonalityProfile = {
  vertical: "Window treatments",
  region: "Canada",
  busyMonths: [3, 4, 5, 6, 7, 8, 9, 10],
  busyWindowLabel: "Mar-Oct",
};

const WINDOW_TREATMENTS_US_TEMPERATE: ClientSeasonalityProfile = {
  vertical: "Window treatments",
  region: "US temperate (CA / GA)",
  busyMonths: [3, 4, 5, 6, 7, 8, 9, 10],
  busyWindowLabel: "Mar-Oct",
};

const WINDOW_TREATMENTS_FLORIDA: ClientSeasonalityProfile = {
  vertical: "Window treatments",
  region: "Florida (snowbird market)",
  busyMonths: [11, 12, 1, 2, 3, 4],
  busyWindowLabel: "Nov-Apr",
};

const WINDOW_TREATMENTS_ARIZONA: ClientSeasonalityProfile = {
  vertical: "Window treatments",
  region: "Phoenix, Arizona",
  busyMonths: [10, 11, 12, 1, 2, 3, 4, 5, 6],
  busyWindowLabel: "Oct-Jun",
};

const INTERIOR_DESIGN_FLORIDA: ClientSeasonalityProfile = {
  vertical: "Interior design",
  region: "South Florida (snowbird market)",
  busyMonths: [11, 12, 1, 2, 3, 4],
  busyWindowLabel: "Nov-Apr",
};

const INTERIOR_DESIGN_CANADA: ClientSeasonalityProfile = {
  vertical: "Interior design",
  region: "Manitoba, Canada",
  busyMonths: [4, 5, 6, 7, 8, 9, 10],
  busyWindowLabel: "Apr-Oct",
};

const ACCOUNTING_CANADA: ClientSeasonalityProfile = {
  vertical: "Accounting",
  region: "Alberta, Canada",
  busyMonths: [1, 2, 3, 4, 5, 6],
  busyWindowLabel: "Jan-Jun",
};

const DIGITAL_MARKETING_B2B: ClientSeasonalityProfile = {
  vertical: "Digital marketing",
  region: "Alberta / North America B2B",
  busyMonths: [1, 2, 3, 9, 10, 11],
  busyWindowLabel: "Jan-Mar, Sep-Nov",
};

const PAINTING_ALBERTA: ClientSeasonalityProfile = {
  vertical: "Painting",
  region: "Edmonton, Alberta",
  busyMonths: [4, 5, 6, 7, 8, 9, 10],
  busyWindowLabel: "Apr-Oct",
};

const OUTDOOR_LIVING_ALBERTA: ClientSeasonalityProfile = {
  vertical: "Outdoor living",
  region: "Edmonton area, Alberta",
  busyMonths: [4, 5, 6, 7, 8, 9, 10],
  busyWindowLabel: "Apr-Oct",
};

const EVENT_RENTALS_ALBERTA: ClientSeasonalityProfile = {
  vertical: "Event rentals",
  region: "Edmonton area, Alberta",
  busyMonths: [4, 5, 6, 7, 8, 9, 10],
  busyWindowLabel: "Apr-Oct",
};

const WASTE_REMOVAL_ALBERTA: ClientSeasonalityProfile = {
  vertical: "Waste removal",
  region: "Edmonton, Alberta",
  busyMonths: [4, 5, 6, 7, 8, 9, 10],
  busyWindowLabel: "Apr-Oct",
};

const SEASONALITY_BY_HOST_LABEL: Record<string, ClientSeasonalityProfile> = {
  advanceblindsanddrapery: WINDOW_TREATMENTS_CANADA,
  blindmagic: WINDOW_TREATMENTS_CANADA,
  blindmagic1stg: WINDOW_TREATMENTS_CANADA,
  blindswest: WINDOW_TREATMENTS_CANADA,
  customshadesoflondon: WINDOW_TREATMENTS_CANADA,
  nightanddaydecor: WINDOW_TREATMENTS_CANADA,
  dminteriorsanddesign: WINDOW_TREATMENTS_US_TEMPERATE,
  eliteshadings: WINDOW_TREATMENTS_US_TEMPERATE,
  shutterspot: WINDOW_TREATMENTS_US_TEMPERATE,
  intheshadeflorida: WINDOW_TREATMENTS_FLORIDA,
  lindseyblindsetc: WINDOW_TREATMENTS_FLORIDA,
  superiorblinds: WINDOW_TREATMENTS_ARIZONA,
  interiorsbylaura: INTERIOR_DESIGN_FLORIDA,
  tailoredinteriors: INTERIOR_DESIGN_CANADA,
  kwbllp: ACCOUNTING_CANADA,
  neodigital: DIGITAL_MARKETING_B2B,
  phoenixpainting: PAINTING_ALBERTA,
  "posh-outdoors": OUTDOOR_LIVING_ALBERTA,
  superiortentrentals: EVENT_RENTALS_ALBERTA,
  youjunkit: WASTE_REMOVAL_ALBERTA,
};

const SEASONALITY_BY_NAME: Record<string, ClientSeasonalityProfile> = {
  "advance blinds": WINDOW_TREATMENTS_CANADA,
  "blind magic": WINDOW_TREATMENTS_CANADA,
  "blinds west": WINDOW_TREATMENTS_CANADA,
  "custom shades of london": WINDOW_TREATMENTS_CANADA,
  "night & day decor": WINDOW_TREATMENTS_CANADA,
  "dm interiors": WINDOW_TREATMENTS_US_TEMPERATE,
  "elite shutters & shadings": WINDOW_TREATMENTS_US_TEMPERATE,
  "blind spot": WINDOW_TREATMENTS_US_TEMPERATE,
  "shutter spot": WINDOW_TREATMENTS_US_TEMPERATE,
  "in the shade": WINDOW_TREATMENTS_FLORIDA,
  "lindsey blinds": WINDOW_TREATMENTS_FLORIDA,
  "superior blinds": WINDOW_TREATMENTS_ARIZONA,
  "interiors by laura": INTERIOR_DESIGN_FLORIDA,
  "tailored interiors": INTERIOR_DESIGN_CANADA,
  kwb: ACCOUNTING_CANADA,
  "neo digital": DIGITAL_MARKETING_B2B,
  "phoenix painting": PAINTING_ALBERTA,
  "posh outdoors": OUTDOOR_LIVING_ALBERTA,
  "superior tent rentals": EVENT_RENTALS_ALBERTA,
  "you junk it... i dump it": WASTE_REMOVAL_ALBERTA,
  "you junk it… i dump it": WASTE_REMOVAL_ALBERTA,
};

function hostLabelFromUrl(siteUrl?: string): string {
  const raw = String(siteUrl ?? "").trim();
  if (!raw) return "";
  try {
    const host = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname
      .replace(/^www\./i, "")
      .toLowerCase();
    return host.split(".")[0] ?? "";
  } catch {
    return "";
  }
}

function monthFromYmd(ymd?: string): number | null {
  const raw = String(ymd ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const month = Number(raw.slice(5, 7));
  return Number.isInteger(month) && month >= 1 && month <= 12 ? month : null;
}

export function seasonalityProfileForSite(
  siteUrl?: string,
  siteName?: string,
): ClientSeasonalityProfile | null {
  const hostLabel = hostLabelFromUrl(siteUrl);
  if (hostLabel && SEASONALITY_BY_HOST_LABEL[hostLabel]) {
    return SEASONALITY_BY_HOST_LABEL[hostLabel];
  }
  const normalizedName = String(siteName ?? "").trim().toLowerCase();
  if (normalizedName && SEASONALITY_BY_NAME[normalizedName]) {
    return SEASONALITY_BY_NAME[normalizedName];
  }
  return null;
}

/** Resolve "Busy season" or "Off season" for a portfolio client in the reported month (YYYY-MM-DD). */
export function resolveClientSeasonLabel(
  siteUrl: string | undefined,
  siteName: string | undefined,
  monthStartYmd: string | undefined,
): TaskSummarySeasonLabel | null {
  const profile = seasonalityProfileForSite(siteUrl, siteName);
  const month = monthFromYmd(monthStartYmd);
  if (!profile || month === null) return null;
  return profile.busyMonths.includes(month) ? "Busy season" : "Off season";
}
