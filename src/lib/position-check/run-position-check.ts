import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";
import type {
  PositionCheckFormState,
  PositionCheckSerpRequest,
  PositionCheckSerpResponse,
} from "@/components/position-check/position-check-types";
import { googleGlForCountry } from "@/lib/position-check/google-verify-url";
import {
  resolveNearMeKeyword,
  resolvePositionCheckGeo,
} from "@/lib/position-check/location-geo";
import { composeLocationName } from "@/lib/position-check/location-options";

/** DFS depth counts every SERP slot; floor 50 so unique organics still fill page 1. */
const SERP_DEPTH_MIN = 50;
const SERP_DEPTH_MAX = 100;

/** Match live Google host for the market when Parameters SE domain is blank. */
function defaultSeDomain(country: string): string {
  const gl = googleGlForCountry(country);
  if (gl === "us") return "google.com";
  return `google.${gl}`;
}

export function formToSerpRequest(form: PositionCheckFormState): PositionCheckSerpRequest {
  const locationName = composeLocationName(
    form.locationCity,
    form.locationRegion,
    form.locationCountry,
  );
  const geo = resolvePositionCheckGeo({
    locationCity: form.locationCity,
    locationCode: form.locationCode,
    locationCoordinate: form.locationCoordinate,
  });

  const req: PositionCheckSerpRequest = {
    keyword: resolveNearMeKeyword(form.keyword, form.locationCity),
    language_code: form.languageCode.trim() || "en",
    device: form.device,
    os: form.os,
    depth: Math.max(SERP_DEPTH_MIN, Math.min(SERP_DEPTH_MAX, form.depth || SERP_DEPTH_MIN)),
  };

  // GPS for organic (stable); location_code as backup; name always for near-me pin on server.
  if (geo.locationCoordinate) {
    req.location_coordinate = geo.locationCoordinate;
  }
  if (geo.locationCode != null && geo.locationCode > 0) {
    req.location_code = geo.locationCode;
  }
  if (locationName) {
    req.location_name = locationName;
  }

  const seDomain = form.seDomain.trim() || defaultSeDomain(form.locationCountry);
  if (seDomain) req.se_domain = seDomain;
  if (form.searchParam.trim()) req.search_param = form.searchParam.trim();
  if (form.loadAsyncAiOverview) req.load_async_ai_overview = true;
  if (form.peopleAlsoAskClickDepth > 0) {
    req.people_also_ask_click_depth = form.peopleAlsoAskClickDepth;
  }
  if (form.includeMaps) req.include_maps = true;
  if (form.groupOrganicResults) req.group_organic_results = true;
  return req;
}

export async function runPositionCheckSerp(
  form: PositionCheckFormState,
): Promise<PositionCheckSerpResponse> {
  const body = formToSerpRequest(form);
  if (!body.keyword) {
    throw new Error("Keyword is required.");
  }
  if (
    body.include_maps &&
    !body.location_coordinate &&
    !body.location_name &&
    body.location_code == null
  ) {
    throw new Error("City, state/province, and country are required when Maps is enabled.");
  }

  const res = await fetch(backendApiUrl("/position-check/serp"), {
    method: "POST",
    headers: neoPulseApiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify(body),
  });
  const data = (await res.json()) as PositionCheckSerpResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Position check failed (${res.status})`);
  }
  return data;
}
