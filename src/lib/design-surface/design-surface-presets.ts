import rawPresets from "../../../wordpress-plugins/neo-pulse-app/includes/design-surface/design-surface-presets.json";
import type { DesignDocument } from "@/lib/design-surface/design-surface-catalog";

export type DesignPresetPatch = {
  color?: Partial<DesignDocument["color"]>;
  brand?: Partial<DesignDocument["brand"]>;
  shape?: Partial<DesignDocument["shape"]>;
  type?: Partial<DesignDocument["type"]>;
  layout?: Partial<DesignDocument["layout"]>;
  charts?: Partial<DesignDocument["charts"]>;
  visibility?: Partial<DesignDocument["visibility"]>;
};

export type DesignPreset = {
  slug: string;
  name: string;
  description: string;
  patch: DesignPresetPatch;
};

type RawPresetEntry = {
  name: string;
  description: string;
  patch: DesignPresetPatch;
};

export const DESIGN_PRESETS: readonly DesignPreset[] = Object.entries(
  rawPresets as Record<string, RawPresetEntry>,
).map(([slug, entry]) => ({
  slug,
  name: entry.name,
  description: entry.description,
  patch: entry.patch,
}));

export function applyDesignPresetPatch(base: DesignDocument, patch: DesignPresetPatch): DesignDocument {
  return {
    ...base,
    color: patch.color ? { ...base.color, ...patch.color } : base.color,
    brand: patch.brand ? { ...base.brand, ...patch.brand } : base.brand,
    shape: patch.shape ? { ...base.shape, ...patch.shape } : base.shape,
    type: patch.type ? { ...base.type, ...patch.type } : base.type,
    layout: patch.layout ? { ...base.layout, ...patch.layout } : base.layout,
    charts: patch.charts ? { ...base.charts, ...patch.charts } : base.charts,
    visibility: patch.visibility ? { ...base.visibility, ...patch.visibility } : base.visibility,
  };
}

export function detectMatchingPresetSlug(doc: DesignDocument): string | null {
  for (const preset of DESIGN_PRESETS) {
    const merged = applyDesignPresetPatch(doc, preset.patch);
    if (
      merged.color.canvasBg.toLowerCase() === doc.color.canvasBg.toLowerCase() &&
      merged.color.cardBg.toLowerCase() === doc.color.cardBg.toLowerCase() &&
      merged.color.accentPrimary.toLowerCase() === doc.color.accentPrimary.toLowerCase() &&
      merged.shape.radius === doc.shape.radius &&
      merged.type.fontFamily === doc.type.fontFamily
    ) {
      return preset.slug;
    }
  }
  return null;
}
