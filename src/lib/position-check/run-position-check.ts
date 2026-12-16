import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";
import type {
  PositionCheckFormState,
  PositionCheckSerpRequest,
  PositionCheckSerpResponse,
} from "@/components/position-check/position-check-types";
import { composeLocationName } from "@/lib/position-check/location-options";

export function formToSerpRequest(form: PositionCheckFormState): PositionCheckSerpRequest {
  const locationCode = form.locationCode.trim() ? Number(form.locationCode.trim()) : NaN;
  const locationName = composeLocationName(
    form.locationCity,
    form.locationRegion,
    form.locationCountry,
  );
  const req: PositionCheckSerpRequest = {
    keyword: form.keyword.trim(),
    language_code: form.languageCode.trim() || "en",
    device: form.device,
    os: form.os,
    depth: Math.max(10, Math.min(100, form.depth || 50)),
  };
  if (Number.isFinite(locationCode) && locationCode > 0) {
    req.location_code = locationCode;
  } else if (locationName) {
    req.location_name = locationName;
  }
  if (form.locationCoordinate.trim()) {
    req.location_coordinate = form.locationCoordinate.trim();
  }
  if (form.seDomain.trim()) req.se_domain = form.seDomain.trim();
  if (form.searchParam.trim()) req.search_param = form.searchParam.trim();
  // Full Google parity: always request AI Overview + Maps when the form opts in (defaults on).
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
