import type { OverviewRow } from "@/components/overview/overview-meta-row-types";
import type { WordPressSite } from "@/components/integrations/types";
import { elementorSectionHeadersFromCachedRow } from "@/lib/elementor-page-content/elementor-section-headers-from-cache";
import { lookupOverviewInventoryHitForUrl } from "@/hooks/content-optimization/bulk-seo-extra-text-fast-path";
import type { OverviewSitemapSource } from "@/lib/overview/overview-sitemap-source";
import { downloadFieldsFromInventoryRow } from "@/lib/overview/overview-inventory-seo-fields";

/** Merge warm bulk inventory into the studio row before first paint (no network). */
export function overviewStudioRowFromWarmInventory(
  row: OverviewRow,
  site: WordPressSite | undefined,
  sitemapSource: OverviewSitemapSource,
): OverviewRow {
  if (!site?.id || !row.url?.trim()) return row;

  const hit = lookupOverviewInventoryHitForUrl(site, row.url.trim(), sitemapSource);
  const inv = hit?.row;
  if (!inv?.fields) return row;

  const invFields = downloadFieldsFromInventoryRow(inv);
  const content = String(inv.fields.content ?? "").trim();
  const elementorJson = String(
    (inv.fields as { elementorDataJson?: string }).elementorDataJson ?? "",
  ).trim();
  const title = String(inv.fields.title ?? "").trim();
  const hasElementorHeaders = elementorSectionHeadersFromCachedRow(row).length > 0;
  const hasBody = Boolean(content || elementorJson);
  const hasSeoFields = Boolean(
    invFields.seoResearch?.trim() ||
      invFields.dateModifier?.trim() ||
      invFields.focusKeyword?.trim() ||
      invFields.faq?.trim(),
  );
  if (!hasBody && !hasSeoFields) return row;

  return {
    ...row,
    title: row.title?.trim() || title || row.title,
    postContent: hasElementorHeaders
      ? row.postContent
      : row.postContent?.trim() || content || row.postContent,
    elementorDataJson: hasElementorHeaders
      ? row.elementorDataJson
      : row.elementorDataJson?.trim() || elementorJson || row.elementorDataJson,
    contentFormat: hasElementorHeaders
      ? row.contentFormat
      : row.contentFormat ?? (elementorJson || sitemapSource === "pages" ? "elementor" : row.contentFormat),
    seoResearch: row.seoResearch?.trim() || invFields.seoResearch?.trim() || row.seoResearch,
    dateModifier: row.dateModifier?.trim() || invFields.dateModifier?.trim() || row.dateModifier,
    focusKeyword: row.focusKeyword?.trim() || invFields.focusKeyword?.trim() || row.focusKeyword,
    faq: row.faq?.trim() || invFields.faq?.trim() || row.faq,
    wpModifiedGmt: row.wpModifiedGmt ?? (inv.modified_gmt?.trim() || undefined),
    wpLastRevisionGmt:
      row.wpLastRevisionGmt !== undefined
        ? row.wpLastRevisionGmt
        : inv.last_revision_gmt !== undefined
          ? inv.last_revision_gmt.trim()
          : undefined,
    wpRevisionCount:
      row.wpRevisionCount !== undefined ? row.wpRevisionCount : inv.revision_count,
  };
}
