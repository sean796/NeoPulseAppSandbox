import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";
import type { PositionCheckFormState } from "@/components/position-check/position-check-types";
import { POSITION_CHECK_DEFAULT_FORM } from "@/components/position-check/position-check-types";

export type PositionCheckSettingsResponse = {
  siteId: string;
  form: PositionCheckFormState | null;
  error?: string;
};

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asBool(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/** Merge a server form blob onto defaults so missing keys stay typed. */
export function mergePositionCheckForm(
  raw: Partial<PositionCheckFormState> | null | undefined,
): PositionCheckFormState {
  const base = POSITION_CHECK_DEFAULT_FORM;
  if (!raw || typeof raw !== "object") {
    return { ...base };
  }
  const device = raw.device === "mobile" ? "mobile" : "desktop";
  const os =
    raw.os === "macos" || raw.os === "android" || raw.os === "ios" || raw.os === "windows"
      ? raw.os
      : base.os;
  return {
    keyword: asString(raw.keyword) || base.keyword,
    locationCity: asString(raw.locationCity),
    locationRegion: asString(raw.locationRegion),
    locationCountry: asString(raw.locationCountry) || base.locationCountry,
    locationCode: asString(raw.locationCode),
    locationCoordinate: asString(raw.locationCoordinate),
    languageCode: asString(raw.languageCode) || base.languageCode,
    device,
    os,
    depth: Math.max(10, Math.min(100, asNumber(raw.depth, base.depth))),
    seDomain: asString(raw.seDomain),
    searchParam: asString(raw.searchParam),
    highlightDomain: asString(raw.highlightDomain),
    loadAsyncAiOverview: asBool(raw.loadAsyncAiOverview, base.loadAsyncAiOverview),
    peopleAlsoAskClickDepth: Math.max(
      0,
      Math.min(4, asNumber(raw.peopleAlsoAskClickDepth, base.peopleAlsoAskClickDepth)),
    ),
    includeMaps: asBool(raw.includeMaps, base.includeMaps),
    groupOrganicResults: asBool(raw.groupOrganicResults, base.groupOrganicResults),
  };
}

export async function loadPositionCheckSettings(
  siteId: string,
): Promise<PositionCheckFormState | null> {
  const id = siteId.trim();
  if (!id) return null;
  const res = await fetch(
    backendApiUrl(`/position-check/settings?siteId=${encodeURIComponent(id)}`),
    {
      method: "GET",
      headers: neoPulseApiHeaders(),
    },
  );
  const data = (await res.json()) as PositionCheckSettingsResponse;
  if (!res.ok) {
    throw new Error(data.error || `Failed to load position check settings (${res.status})`);
  }
  if (!data.form) return null;
  return mergePositionCheckForm(data.form);
}

export async function savePositionCheckSettings(
  siteId: string,
  form: PositionCheckFormState,
): Promise<PositionCheckFormState> {
  const id = siteId.trim();
  if (!id) {
    throw new Error("siteId is required.");
  }
  const res = await fetch(backendApiUrl("/position-check/settings"), {
    method: "POST",
    headers: neoPulseApiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ siteId: id, form }),
  });
  const data = (await res.json()) as PositionCheckSettingsResponse;
  if (!res.ok) {
    throw new Error(data.error || `Failed to save position check settings (${res.status})`);
  }
  return mergePositionCheckForm(data.form);
}
