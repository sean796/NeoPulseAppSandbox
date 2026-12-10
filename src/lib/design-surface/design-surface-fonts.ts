import googleFontsCatalog from "../../../wordpress-plugins/neo-pulse-app/includes/design-surface/google-fonts-catalog.json";

/**
 * Google Fonts catalog shared with the PHP server (same JSON file).
 * `spec` is the Google CSS2 family parameter, or null for system fonts that do not load from Google.
 */
export type DesignFontEntry = { family: string; category: string; spec: string | null };

export const DESIGN_FONTS: readonly DesignFontEntry[] = (googleFontsCatalog as { fonts: DesignFontEntry[] }).fonts;

const BY_FAMILY = new Map(DESIGN_FONTS.map((font) => [font.family, font]));

export function findDesignFont(family: string): DesignFontEntry | undefined {
  return BY_FAMILY.get(family);
}

/** Case-insensitive name search. Results keep the catalog order (most popular first). */
export function searchDesignFonts(query: string, limit: number): { total: number; fonts: DesignFontEntry[] } {
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? DESIGN_FONTS.filter((font) => font.family.toLowerCase().includes(needle))
    : DESIGN_FONTS.slice();
  return { total: matches.length, fonts: matches.slice(0, limit) };
}

/** CSS font stack for a family. The server validates families, so an unknown name is only a stack, not a fallback. */
export function designFontStack(family: string): string {
  const category = findDesignFont(family)?.category;
  const generic = category === "Serif" ? "serif" : category === "Monospace" ? "monospace" : "sans-serif";
  return `"${family}", ${generic}`;
}
