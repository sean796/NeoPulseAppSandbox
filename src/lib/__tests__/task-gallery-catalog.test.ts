import { describe, expect, it } from "vitest";
import {
  searchTaskGalleryItems,
  TASK_GALLERY_CATEGORIES,
  TASK_GALLERY_CATEGORY_LABELS,
  TASK_GALLERY_ITEMS,
} from "@/lib/task-gallery-catalog";

describe("task-gallery-catalog", () => {
  it("has unique ids and keywords", () => {
    const ids = TASK_GALLERY_ITEMS.map((item) => item.id);
    const keywords = TASK_GALLERY_ITEMS.map((item) => item.keyword);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(keywords).size).toBe(keywords.length);
  });

  it("uses only known categories with non-empty copy", () => {
    for (const item of TASK_GALLERY_ITEMS) {
      expect(TASK_GALLERY_CATEGORIES.includes(item.category)).toBe(true);
      expect(item.id.trim().length).toBeGreaterThan(0);
      expect(item.keyword.trim().length).toBeGreaterThan(0);
      expect(item.title.trim().length).toBeGreaterThan(0);
      expect(item.description.trim().length).toBeGreaterThan(0);
      expect(TASK_GALLERY_CATEGORY_LABELS[item.category].trim().length).toBeGreaterThan(0);
    }
  });

  it("contains no em dashes in gallery copy", () => {
    for (const item of TASK_GALLERY_ITEMS) {
      expect(item.title.includes("\u2014")).toBe(false);
      expect(item.description.includes("\u2014")).toBe(false);
    }
    for (const label of Object.values(TASK_GALLERY_CATEGORY_LABELS)) {
      expect(label.includes("\u2014")).toBe(false);
    }
  });

  it("filters by category and substring query", () => {
    const contentOnly = searchTaskGalleryItems(TASK_GALLERY_ITEMS, "", "content");
    expect(contentOnly.every((item) => item.category === "content")).toBe(true);
    expect(contentOnly.length).toBeGreaterThan(0);

    const gsc = searchTaskGalleryItems(TASK_GALLERY_ITEMS, "gsc", "all");
    expect(gsc.some((item) => item.id === "gsc-reporting")).toBe(true);
  });
});
