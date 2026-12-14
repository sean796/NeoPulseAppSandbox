/**
 * Live-page multimedia and schema evidence for Client Highlights category focus.
 */

import { z } from "zod";
import { backendApiUrl } from "@/lib/wordpress-api/connection";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";

const HighlightWorkPageSchema = z.object({
  path: z.string().min(1),
  clicks: z.number(),
  impressions: z.number(),
  ctr: z.number(),
  position: z.number(),
  ga4Views: z.number().optional(),
  videoCount: z.number().optional(),
  imageCount: z.number().optional(),
  gallery: z.boolean().optional(),
  schemaTypes: z.array(z.string()).optional(),
});

const HighlightWorkTotalsSchema = z.object({
  pageCount: z.number(),
  clicks: z.number(),
  impressions: z.number(),
  ctr: z.number(),
  position: z.number(),
  ga4Views: z.number(),
});

export const HighlightWorkEvidenceSchema = z.object({
  ok: z.boolean(),
  error: z.string().optional(),
  multimediaPages: z.array(HighlightWorkPageSchema).optional(),
  schemaPages: z.array(HighlightWorkPageSchema).optional(),
  multimediaTotals: HighlightWorkTotalsSchema.optional(),
  schemaTotals: HighlightWorkTotalsSchema.optional(),
});

export type HighlightWorkEvidence = z.infer<typeof HighlightWorkEvidenceSchema>;

function formatWorkTotals(label: string, totals: z.infer<typeof HighlightWorkTotalsSchema> | undefined): string {
  if (!totals) return "";
  return `${label} totals: ${totals.pageCount} pages, GSC clicks ${totals.clicks}, impressions ${totals.impressions}, CTR ${(totals.ctr * 100).toFixed(1)}%, position ${totals.position.toFixed(1)}, GA4 views ${totals.ga4Views}.`;
}

function formatWorkPage(page: z.infer<typeof HighlightWorkPageSchema>): string {
  const bits = [
    page.path,
    `GSC clicks ${page.clicks}`,
    `impressions ${page.impressions}`,
    `CTR ${(page.ctr * 100).toFixed(1)}%`,
    `position ${page.position.toFixed(1)}`,
  ];
  if (typeof page.ga4Views === "number") bits.push(`GA4 views ${page.ga4Views}`);
  if (typeof page.videoCount === "number") bits.push(`videos ${page.videoCount}`);
  if (typeof page.imageCount === "number") bits.push(`images ${page.imageCount}`);
  if (page.gallery) bits.push("gallery");
  if (page.schemaTypes && page.schemaTypes.length > 0) bits.push(`schema ${page.schemaTypes.join(", ")}`);
  return `- ${bits.join(" | ")}`;
}

export function formatHighlightWorkEvidenceText(
  evidence: HighlightWorkEvidence,
  categoryFocus: string[],
): string {
  const blocks: string[] = ["Work evidence from live pages. Use only these named pages and these page stats."];
  if (categoryFocus.includes("multimedia")) {
    const pages = evidence.multimediaPages ?? [];
    blocks.push(formatWorkTotals("Multimedia", evidence.multimediaTotals));
    blocks.push("Multimedia pages:");
    blocks.push(...pages.map(formatWorkPage));
  }
  if (categoryFocus.includes("schema")) {
    const pages = evidence.schemaPages ?? [];
    blocks.push(formatWorkTotals("Schema", evidence.schemaTotals));
    blocks.push("Schema pages:");
    blocks.push(...pages.map(formatWorkPage));
  }
  return blocks.filter(Boolean).join("\n");
}

export function highlightFocusNeedsWorkEvidence(categoryFocus: string[]): boolean {
  return categoryFocus.includes("multimedia") || categoryFocus.includes("schema");
}

export async function fetchHighlightWorkEvidence(
  siteId: string,
  categoryFocus: string[],
  signal?: AbortSignal,
): Promise<HighlightWorkEvidence> {
  const res = await fetch(backendApiUrl("/api/seo-outcomes/highlight-work-evidence"), {
    method: "POST",
    credentials: "include",
    headers: neoPulseApiHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({ siteId }),
    signal,
  });
  const data = HighlightWorkEvidenceSchema.safeParse(await res.json().catch(() => null));
  if (!res.ok || !data.success || !data.data.ok) {
    throw new Error(
      (data.success && data.data.error) || "Could not load multimedia and schema page evidence.",
    );
  }
  if (categoryFocus.includes("multimedia") && (data.data.multimediaPages ?? []).length === 0) {
    throw new Error("No live multimedia pages were found for this site.");
  }
  if (categoryFocus.includes("schema") && (data.data.schemaPages ?? []).length === 0) {
    throw new Error("No live page-level schema was found for this site.");
  }
  return data.data;
}
