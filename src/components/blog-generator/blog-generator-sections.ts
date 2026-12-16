import type { LucideIcon } from "lucide-react";
import {
  Crosshair,
  MessageSquare,
  SearchCheck,
} from "lucide-react";
import { parseGeneratorSectionFromPath } from "@/lib/agent-runs/agent-run-optimizer-url";

export type BlogGeneratorSectionId =
  | "opt"
  | "bulk-csv"
  | "bulk-prompt"
  | "creator-studio"
  | "position-check"
  | "bulk-blog-import"
  | "bulk-press-release"
  | "entity"
  | "flow"
  | "image"
  | "research";

/** Active Tools → SEO generator rows (Opt, Creator, Position Check). */
const BLOG_GENERATOR_SECTION_IDS: BlogGeneratorSectionId[] = [
  "opt",
  "creator-studio",
  "position-check",
];

export function isBlogGeneratorSectionId(value: string): value is BlogGeneratorSectionId {
  return (BLOG_GENERATOR_SECTION_IDS as string[]).includes(value);
}

/** Legacy generator/report/entity/csv/import/PR/flow tab and deep links map to Opt or Creator Studio. */
export function coerceBlogGeneratorSectionId(value: string): BlogGeneratorSectionId {
  if (value === "report") return "opt";
  if (
    value === "entity" ||
    value === "competitor" ||
    value === "bulk-csv" ||
    value === "bulk-blog-import" ||
    value === "bulk-prompt" ||
    value === "vertical-benchmarks" ||
    value === "bulk-press-release" ||
    value === "flow" ||
    value === "image" ||
    value === "research"
  ) {
    return "creator-studio";
  }
  if (isBlogGeneratorSectionId(value)) return value;
  return "creator-studio";
}

export type BlogGeneratorSectionDef = {
  id: BlogGeneratorSectionId;
  label: string;
  icon: LucideIcon;
};

export const BLOG_GENERATOR_SECTION_DEFS: BlogGeneratorSectionDef[] = [
  { id: "opt", label: "Opt", icon: Crosshair },
  { id: "creator-studio", label: "Creator", icon: MessageSquare },
  { id: "position-check", label: "Position Check", icon: SearchCheck },
];

const SECTION_BY_ID = new Map(BLOG_GENERATOR_SECTION_DEFS.map((def) => [def.id, def]));

export function getBlogGeneratorSectionMeta(id: BlogGeneratorSectionId): BlogGeneratorSectionDef {
  return SECTION_BY_ID.get(id) ?? BLOG_GENERATOR_SECTION_DEFS[1];
}

function blogGeneratorLongestSectionLabel(): string {
  const labels = BLOG_GENERATOR_SECTION_DEFS.map((def) => def.label);
  return labels.reduce(
    (max, label) => (label.length > max.length ? label : max),
    labels[0] ?? " ",
  );
}

/** Sizes icon + title to longest section label (typography-accurate; keeps sitemap/schedule from shifting). */
export function blogGeneratorTitleLeadingSlotProps(): { reserveLabel: string } {
  return { reserveLabel: blogGeneratorLongestSectionLabel() };
}

export const BLOG_GENERATOR_SECTION_STORAGE_KEY = "neo-pulse-blog-generator-section";

export function readStoredBlogGeneratorSection(): BlogGeneratorSectionId {
  try {
    if (typeof window !== "undefined" && window.location?.pathname) {
      const fromPath = parseGeneratorSectionFromPath(window.location.pathname);
      if (fromPath) {
        const coerced = coerceBlogGeneratorSectionId(fromPath);
        sessionStorage.setItem(BLOG_GENERATOR_SECTION_STORAGE_KEY, coerced);
        return coerced;
      }
    }
    const v = sessionStorage.getItem(BLOG_GENERATOR_SECTION_STORAGE_KEY);
    if (
      v === "competitor" ||
      v === "entity" ||
      v === "bulk-csv" ||
      v === "bulk-blog-import" ||
      v === "bulk-prompt" ||
      v === "bulk-press-release" ||
      v === "flow" ||
      v === "image"
    ) {
      sessionStorage.setItem(BLOG_GENERATOR_SECTION_STORAGE_KEY, "creator-studio");
      return "creator-studio";
    }
    if (v === "report") {
      sessionStorage.setItem(BLOG_GENERATOR_SECTION_STORAGE_KEY, "opt");
      return "opt";
    }
    if (v && isBlogGeneratorSectionId(v)) {
      return v;
    }
  } catch {
    /* ignore */
  }
  return "creator-studio";
}

type BlogGeneratorSectionListener = (section: BlogGeneratorSectionId) => void;

const sectionListeners = new Set<BlogGeneratorSectionListener>();

export function registerBlogGeneratorSectionListener(
  listener: BlogGeneratorSectionListener | null,
): void {
  if (listener) sectionListeners.add(listener);
}

export function unregisterBlogGeneratorSectionListener(
  listener: BlogGeneratorSectionListener,
): void {
  sectionListeners.delete(listener);
}

export function notifyBlogGeneratorSectionChange(section: BlogGeneratorSectionId): void {
  for (const listener of sectionListeners) {
    listener(section);
  }
}

export function writeStoredBlogGeneratorSection(section: BlogGeneratorSectionId): void {
  try {
    sessionStorage.setItem(BLOG_GENERATOR_SECTION_STORAGE_KEY, section);
  } catch {
    /* ignore */
  }
  notifyBlogGeneratorSectionChange(section);
}
