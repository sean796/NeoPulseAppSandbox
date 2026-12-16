import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";
import type { DesignDocument } from "@/lib/design-surface/design-surface-catalog";
import type { UserLiveViewSummary } from "@/lib/design-surface/user-live-view";

export type DesignApiResult<T> = ({ ok: true } & T) | { ok: false; error: string };

export type DesignTokenRow = {
  id: number;
  label: string;
  createdAt: string;
  lastUsedAt: string | null;
  /** Null when the token has no write-target list. Labels only, never the secret. */
  allowedWriteTargets?: string[] | null;
};

export type MyDesignData = {
  design: DesignDocument;
  liveView?: UserLiveViewSummary;
  hasToken: boolean;
  tokens?: DesignTokenRow[];
  canManageBrands: boolean;
};

export type BrandRow = {
  id: number;
  slug: string;
  name: string;
  isDefault: boolean;
  design: DesignDocument;
};

export type DesignAssignment = {
  client_slug: string;
  brand_id: number;
  brand_slug: string;
  brand_name: string;
};

export type DesignUserRow = { id: number; email: string; display_name: string };

export type DesignUserView = {
  user: { id: number; email: string; displayName: string };
  design: DesignDocument;
  liveView?: UserLiveViewSummary;
  readOnly: true;
};

async function request<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<DesignApiResult<T>> {
  try {
    const { json, ...rest } = init ?? {};
    const res = await fetch(backendApiUrl(path), {
      ...rest,
      headers: neoPulseApiHeaders({
        ...(json !== undefined ? { "Content-Type": "application/json" } : {}),
        ...(rest.headers as Record<string, string> | undefined),
      }),
      body: json !== undefined ? JSON.stringify(json) : rest.body,
      credentials: "include",
      cache: "no-store",
    });
    const data = (await res.json()) as { ok?: boolean; error?: string } & T;
    if (!res.ok || data.ok !== true) {
      return { ok: false, error: data.error || `Request failed (${res.status})` };
    }
    return { ok: true, ...data };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Network error" };
  }
}

export function fetchMyDesign(): Promise<DesignApiResult<MyDesignData>> {
  return request<MyDesignData>("/design-surface/me");
}

export function fetchMyLiveView(): Promise<DesignApiResult<{ liveView: UserLiveViewSummary }>> {
  return request<{ liveView: UserLiveViewSummary }>("/design-surface/me/live-view");
}

export function patchMyDesign(
  design: DesignDocument,
): Promise<DesignApiResult<{ design: DesignDocument; liveView?: UserLiveViewSummary }>> {
  return request("/design-surface/me", { method: "PATCH", json: { patch: design } });
}

export function resetMyDesign(): Promise<
  DesignApiResult<{ design: DesignDocument; liveView?: UserLiveViewSummary }>
> {
  return request("/design-surface/me/reset", { method: "POST", json: { confirm: true } });
}

export function issueDesignToken(
  label?: string,
): Promise<DesignApiResult<{ token: string; tokenRow?: DesignTokenRow; tokens?: DesignTokenRow[]; hasToken?: boolean; note: string }>> {
  return request("/design-surface/token", {
    method: "POST",
    json: label ? { label } : {},
  });
}

export function revokeDesignToken(
  tokenId?: number,
): Promise<DesignApiResult<{ hasToken: boolean; tokens?: DesignTokenRow[] }>> {
  if (typeof tokenId === "number" && tokenId > 0) {
    return request(`/design-surface/tokens/${tokenId}`, { method: "DELETE" });
  }
  return request("/design-surface/token", { method: "DELETE" });
}

export function fetchBrands(): Promise<DesignApiResult<{ brands: BrandRow[] }>> {
  return request("/design-surface/brands");
}

export function createBrand(name: string): Promise<DesignApiResult<{ brand: BrandRow }>> {
  return request("/design-surface/brands", { method: "POST", json: { name } });
}

export function patchBrand(slug: string, design: DesignDocument): Promise<DesignApiResult<{ brand: BrandRow }>> {
  return request(`/design-surface/brands/${encodeURIComponent(slug)}`, { method: "PATCH", json: { patch: design } });
}

export function resetBrand(slug: string): Promise<DesignApiResult<{ brand: BrandRow }>> {
  return request(`/design-surface/brands/${encodeURIComponent(slug)}/reset`, {
    method: "POST",
    json: { confirm: true },
  });
}

export function fetchAssignments(): Promise<DesignApiResult<{ assignments: DesignAssignment[] }>> {
  return request("/design-surface/assignments");
}

export function assignBrand(clientSlug: string, brandSlug: string): Promise<DesignApiResult<{ clientSlug: string }>> {
  return request("/design-surface/assignments", { method: "PUT", json: { clientSlug, brandSlug } });
}

export function fetchDesignUsers(): Promise<DesignApiResult<{ users: DesignUserRow[] }>> {
  return request("/design-surface/users");
}

export function fetchDesignUser(userId: number): Promise<DesignApiResult<DesignUserView>> {
  return request(`/design-surface/users/${userId}`);
}

export type LayoutPresetSummary = {
  id: string;
  name: string;
  role: string;
  description: string;
  previewRows: number[][];
  swatches?: string[];
  surfaces: string[];
  resetAllSurfaces: boolean;
};

export function fetchLayoutPresets(): Promise<DesignApiResult<{ presets: LayoutPresetSummary[] }>> {
  return request("/design-surface/layout-presets");
}

export function applyLayoutPreset(
  target: string,
  presetId: string,
  dryRun = false,
): Promise<DesignApiResult<{ presetId: string; target: string; appliedSurfaces: string[]; design: DesignDocument }>> {
  return request(`/design-surface/${encodeURIComponent(target)}/layout-presets/${encodeURIComponent(presetId)}`, {
    method: "POST",
    json: { dryRun },
  });
}

export function cloneDesignFromTarget(
  source: string,
  target: string,
): Promise<DesignApiResult<{ design: DesignDocument }>> {
  return request("/design-surface/clone", {
    method: "POST",
    json: { source, target },
  });
}

/** Public share-link lookup. Carries no user data and no session. */
export async function fetchShareBrandDesign(
  clientSlug: string,
): Promise<DesignApiResult<{ brand: { slug: string; name: string }; design: DesignDocument }>> {
  try {
    const url = `${backendApiUrl("/design-surface/share")}?clientSlug=${encodeURIComponent(clientSlug)}`;
    const res = await fetch(url, { cache: "no-store" });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok || data.ok !== true) {
      return { ok: false, error: data.error || `Request failed (${res.status})` };
    }
    return data as DesignApiResult<{ brand: { slug: string; name: string }; design: DesignDocument }> & { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Network error" };
  }
}
