import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";
import type { DesignDocument } from "@/lib/design-surface/design-surface-catalog";

export type DesignApiResult<T> = ({ ok: true } & T) | { ok: false; error: string };

export type MyDesignData = {
  design: DesignDocument;
  hasToken: boolean;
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

export function patchMyDesign(design: DesignDocument): Promise<DesignApiResult<{ design: DesignDocument }>> {
  return request("/design-surface/me", { method: "PATCH", json: { patch: design } });
}

export function resetMyDesign(): Promise<DesignApiResult<{ design: DesignDocument }>> {
  return request("/design-surface/me/reset", { method: "POST", json: { confirm: true } });
}

export function issueDesignToken(): Promise<DesignApiResult<{ token: string; note: string }>> {
  return request("/design-surface/token", { method: "POST" });
}

export function revokeDesignToken(): Promise<DesignApiResult<{ hasToken: boolean }>> {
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
