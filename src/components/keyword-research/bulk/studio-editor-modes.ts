import type { BlogGeneratorSectionId } from "@/components/blog-generator/blog-generator-sections";

/**
 * Creator is the only header mode. `press-release` is opened by the profile skill Run
 * (not listed in STUDIO_EDITOR_MODE_OPTIONS). Industry Verticals is a compose modal.
 */
export type StudioEditorModeId = "creator" | "press-release";

export type StudioEditorModeOption = {
  id: StudioEditorModeId;
  label: string;
};

export const STUDIO_EDITOR_MODE_OPTIONS: readonly StudioEditorModeOption[] = [
  { id: "creator", label: "Creator Studio" },
] as const;

export const STUDIO_EDITOR_MODE_STORAGE_KEY = "neo-pulse:studio-editor-mode:v1";

/** Session flag: profile skill Run should open focused PR compose. */
export const PRESS_RELEASE_COMPOSE_REQUEST_KEY = "neo-pulse:press-release-compose-request";

export const STUDIO_EDITOR_MODE_CHANGE_EVENT = "neo-pulse:studio-editor-mode";

export function requestPressReleaseCompose(): void {
  try {
    sessionStorage.setItem(PRESS_RELEASE_COMPOSE_REQUEST_KEY, "1");
    sessionStorage.setItem(STUDIO_EDITOR_MODE_STORAGE_KEY, "press-release");
  } catch {
    /* ignore */
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(STUDIO_EDITOR_MODE_CHANGE_EVENT, { detail: "press-release" }),
    );
  }
}

export function consumePressReleaseComposeRequest(): boolean {
  try {
    const raw = sessionStorage.getItem(PRESS_RELEASE_COMPOSE_REQUEST_KEY);
    if (raw === "1") {
      sessionStorage.removeItem(PRESS_RELEASE_COMPOSE_REQUEST_KEY);
      return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

export function isStudioEditorModeId(value: string): value is StudioEditorModeId {
  return value === "creator" || value === "press-release";
}

function coerceLegacyStudioEditorMode(raw: string): StudioEditorModeId | null {
  if (raw === "press-release") return "press-release";
  if (
    raw === "prompt" ||
    raw === "blog-import" ||
    raw === "csv" ||
    raw === "vertical-benchmarks" ||
    raw === "creator"
  ) {
    return "creator";
  }
  return null;
}

export function readStoredStudioEditorMode(
  activeSection?: BlogGeneratorSectionId,
): StudioEditorModeId {
  try {
    if (consumePressReleaseComposeRequest()) {
      return "press-release";
    }
    if (activeSection === "bulk-press-release") return "press-release";
    const raw = sessionStorage.getItem(STUDIO_EDITOR_MODE_STORAGE_KEY);
    if (raw) {
      const coerced = coerceLegacyStudioEditorMode(raw);
      if (coerced) return coerced;
    }
  } catch {
    /* ignore */
  }
  return "creator";
}

export function writeStoredStudioEditorMode(mode: StudioEditorModeId): void {
  try {
    sessionStorage.setItem(STUDIO_EDITOR_MODE_STORAGE_KEY, mode);
  } catch {
    /* ignore */
  }
}

export function blogGeneratorSectionForStudioMode(
  _mode: StudioEditorModeId,
): BlogGeneratorSectionId {
  return "creator-studio";
}
