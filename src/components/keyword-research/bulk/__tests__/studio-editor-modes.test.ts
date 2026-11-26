import { describe, expect, it } from "vitest";
import {
  blogGeneratorSectionForStudioMode,
  isStudioEditorModeId,
  readStoredStudioEditorMode,
  STUDIO_EDITOR_MODE_OPTIONS,
} from "../studio-editor-modes";

describe("studio-editor-modes", () => {
  it("lists Creator Studio only in the header mode options", () => {
    const ids = STUDIO_EDITOR_MODE_OPTIONS.map((o) => o.id);
    expect(ids).toEqual(["creator"]);
    expect(STUDIO_EDITOR_MODE_OPTIONS.find((o) => o.id === "creator")?.label).toBe(
      "Creator Studio",
    );
    expect(ids.includes("csv" as never)).toBe(false);
    expect(ids.includes("prompt" as never)).toBe(false);
    expect(ids.includes("blog-import" as never)).toBe(false);
    expect(ids.includes("vertical-benchmarks" as never)).toBe(false);
    expect(ids.includes("press-release" as never)).toBe(false);
    for (const id of ids) {
      expect(isStudioEditorModeId(id)).toBe(true);
    }
    expect(isStudioEditorModeId("press-release")).toBe(true);
    expect(isStudioEditorModeId("csv")).toBe(false);
    expect(isStudioEditorModeId("prompt")).toBe(false);
    expect(isStudioEditorModeId("blog-import")).toBe(false);
    expect(isStudioEditorModeId("vertical-benchmarks")).toBe(false);
  });

  it("maps studio modes to Creator Studio section", () => {
    expect(blogGeneratorSectionForStudioMode("creator")).toBe("creator-studio");
    expect(blogGeneratorSectionForStudioMode("press-release")).toBe("creator-studio");
  });

  it("resolves initial studio editor mode from storage and activeSection", () => {
    expect(readStoredStudioEditorMode("bulk-press-release")).toBe("press-release");
    expect(readStoredStudioEditorMode("bulk-csv")).toBe("creator");
    expect(readStoredStudioEditorMode("bulk-blog-import")).toBe("creator");
    expect(readStoredStudioEditorMode("bulk-prompt")).toBe("creator");
    expect(readStoredStudioEditorMode("creator-studio")).toBe("creator");
  });
});
