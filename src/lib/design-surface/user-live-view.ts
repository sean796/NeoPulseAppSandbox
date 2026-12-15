/**
 * Per-user Live View contract for Settings UI and DesignSurfaceContext.
 * Mirrors PHP Neo_Pulse_App_Design_Surface_Live_View summary shape.
 * Design data only. Never touches report or integration payloads.
 */

import type { DesignDocument } from "@/lib/design-surface/design-surface-catalog";

export type LiveViewScopeKind = "factory" | "user" | "brand";

export type UserLiveViewOwner = {
  userId: number;
  email: string;
  displayName: string;
};

export type UserLiveViewIsolation = {
  writesOwnRowOnly: boolean;
  otherUsersReadOnly: boolean;
  factoryImmutable: boolean;
  expectedUserEmailHint: string;
};

export type UserLiveViewSummary = {
  scope: LiveViewScopeKind;
  owner: UserLiveViewOwner;
  customizedSurfaces: string[];
  customizedSurfaceCount: number;
  customWidgetCount: number;
  hasCustomizations: boolean;
  isolation: UserLiveViewIsolation;
};

const DEFAULT_ISOLATION: UserLiveViewIsolation = {
  writesOwnRowOnly: true,
  otherUsersReadOnly: true,
  factoryImmutable: true,
  expectedUserEmailHint:
    "Pass expectedUserEmail on writes so the server rejects the wrong dsn_ token.",
};

export function emptyUserLiveViewOwner(partial?: Partial<UserLiveViewOwner>): UserLiveViewOwner {
  return {
    userId: typeof partial?.userId === "number" ? partial.userId : 0,
    email: (partial?.email ?? "").trim().toLowerCase(),
    displayName: (partial?.displayName ?? "").trim(),
  };
}

/** Summarize Live View ownership and customization from a design document. */
export function summarizeUserLiveView(
  owner: UserLiveViewOwner,
  doc: DesignDocument,
  scope: LiveViewScopeKind = "user",
): UserLiveViewSummary {
  const widgets = doc.widgets && typeof doc.widgets === "object" ? doc.widgets : {};
  const custom = doc.customWidgets && typeof doc.customWidgets === "object" ? doc.customWidgets : {};
  const customizedSurfaces = Object.keys(widgets).filter((sid) => {
    const layout = widgets[sid as keyof typeof widgets];
    return Boolean(layout && typeof layout === "object");
  });
  const customWidgetCount = Object.keys(custom).length;
  return {
    scope,
    owner: emptyUserLiveViewOwner(owner),
    customizedSurfaces,
    customizedSurfaceCount: customizedSurfaces.length,
    customWidgetCount,
    hasCustomizations: customizedSurfaces.length > 0 || customWidgetCount > 0,
    isolation: { ...DEFAULT_ISOLATION },
  };
}

/** Prefer server liveView when present; otherwise derive from owner + design. */
export function resolveUserLiveViewSummary(
  server: UserLiveViewSummary | null | undefined,
  owner: UserLiveViewOwner,
  doc: DesignDocument,
  scope: LiveViewScopeKind = "user",
): UserLiveViewSummary {
  if (server && typeof server === "object" && server.owner && Array.isArray(server.customizedSurfaces)) {
    return {
      scope: server.scope === "factory" || server.scope === "brand" ? server.scope : "user",
      owner: emptyUserLiveViewOwner(server.owner),
      customizedSurfaces: server.customizedSurfaces.map(String),
      customizedSurfaceCount:
        typeof server.customizedSurfaceCount === "number"
          ? server.customizedSurfaceCount
          : server.customizedSurfaces.length,
      customWidgetCount: typeof server.customWidgetCount === "number" ? server.customWidgetCount : 0,
      hasCustomizations: Boolean(server.hasCustomizations),
      isolation: {
        ...DEFAULT_ISOLATION,
        ...(server.isolation && typeof server.isolation === "object" ? server.isolation : {}),
      },
    };
  }
  return summarizeUserLiveView(owner, doc, scope);
}
