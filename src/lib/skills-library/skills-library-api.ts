import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";

export type SkillsLibraryFileName = "schema.json" | "prompts.json" | "evals.json";

export type SkillsLibraryFiles = Record<SkillsLibraryFileName, Record<string, unknown>>;

export interface SkillsLibraryPayload {
  ok: boolean;
  skillId: string;
  files: SkillsLibraryFiles;
  error?: string;
}

/** Path slug without dots (WP API paths truncate after `.`). */
export function skillsLibraryPathSlug(skillId: string): string {
  if (skillId === "reporting.semrush.safe-fix") return "semrush-safe-fix";
  if (skillId === "content.posts.gap-check") return "content-posts-gap-check";
  if (skillId === "content.entities.gap-check") return "content-entities-gap-check";
  if (skillId === "content.internal-links.money-pages") return "content-internal-links-money-pages";
  if (skillId === "content.editorial.audit") return "editorial-content-audit";
  if (skillId === "content.product.fact-check") return "fact-checker";
  if (skillId === "content.html.proof") return "html-proof";
  if (skillId === "content.editorial.originality") return "originality-authority";
  if (skillId === "content.aiseo.audit") return "aiseo-blog-audit";
  if (skillId === "content.blog.cannibalization-audit") return "cannibalization-audit";
  if (skillId === "content.press-release.draft") return "press-release";
  if (skillId === "content.research.brief") return "research";
  if (skillId === "content.nap.contact-links") return "nap-contact-link-check";
  if (skillId === "seo.google.updates") return "google-seo-updates";
  if (skillId === "vertical.window-treatments.guide") return "window-treatments-vertical";
  if (skillId === "content.blog.table-usage") return "blog-table-usage";
  if (skillId === "vertical.window-treatments.sitemap-optimizer") return "hunter-douglas-sitemap-optimizer";
  return skillId.replace(/\./g, "-");
}

export async function fetchSkillLibrary(skillId: string): Promise<SkillsLibraryPayload> {
  const slug = skillsLibraryPathSlug(skillId);
  const res = await fetch(backendApiUrl(`/skills-library/${encodeURIComponent(slug)}`), {
    method: "GET",
    credentials: "include",
    headers: neoPulseApiHeaders(),
  });
  const data = (await res.json()) as SkillsLibraryPayload;
  if (!res.ok || !data.ok) {
    throw new Error(data.error ?? `Skills Library ${res.status}`);
  }
  return data;
}

export async function saveSkillLibraryFile(
  skillId: string,
  file: Exclude<SkillsLibraryFileName, "schema.json">,
  document: Record<string, unknown>,
): Promise<SkillsLibraryPayload> {
  const slug = skillsLibraryPathSlug(skillId);
  const res = await fetch(
    backendApiUrl(`/skills-library/${encodeURIComponent(slug)}/${encodeURIComponent(file)}`),
    {
      method: "PUT",
      credentials: "include",
      headers: neoPulseApiHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ document }),
    },
  );
  const data = (await res.json()) as SkillsLibraryPayload;
  if (!res.ok || !data.ok) {
    throw new Error(data.error ?? `Save failed (${res.status})`);
  }
  return data;
}
