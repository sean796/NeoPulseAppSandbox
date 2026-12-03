/** Logo well theme for Integrations / white-label client branding. */
export function normalizeClientLogoBoxTheme(raw: unknown): "black" | "white" {
  return raw === "white" ? "white" : "black";
}
