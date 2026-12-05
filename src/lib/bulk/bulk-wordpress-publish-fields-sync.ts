/**
 * ACF and SEO research sync for bulk WordPress publish rows.
 */

import type { WordPressSite } from '@/components/integrations/types';
import type { CSVRow } from '@/lib/bulk/bulk-csv-parser';
import type { BulkProcessingOptions } from '@/lib/bulk/bulk-auto-generate-types';
import type { BulkGeneratedFile } from '@/lib/bulk-file-manager';
import type { KeywordData } from '@/lib/keyword-types';
import type { PrecomputedAcfSeoBundle } from '@/lib/content-generation/bulk-post-fields-seo-bundle';
import type { FaqEntry } from '@/lib/faq-entries';
import type { IntelligentKeywordResearchMergeResult } from '@/lib/bulk/intelligent-keyword-research-merge';
import type { SemrushBulkEnrichmentResult } from '@/lib/wordpress-api/semrush';
import {
  mergeSemrushFieldsIntoSeoResearchJson,
  resolveRedirectCsvFromKeywordResearch,
  safeTrimSemrushOverviewForAcf,
} from '@/lib/bulk/bulk-keyword-research-artifacts';
import { parseOptimizedMetaFromSeoResearchJson } from '@/lib/bulk/bulk-row-post-fields-meta';
import { buildOptimizedMetaFromKeywordResearch } from '@/lib/content-generation/apply-bulk-meta-from-seo-json';
import { mergeSeoResearchWithMeta, buildAcfPayload } from '@/lib/content-generation/apply-meta-fields-payload';
import { napLocationsFromSite } from '@/lib/content-generation/bulk-faq-in-context';
import {
  patchPostLinkInSeoResearchJson,
  resolveFaqEntriesForVisibleTable,
} from '@/lib/content-generation/bulk-post-fields-seo-bundle';
import {
  appendFaqSectionToPostHtml,
  ensureOpenAccordionFaqDetails,
  FLO_FAQ_CLASS,
  upgradeLegacyFloFaqTableHtml,
} from '@/lib/overview/overview-blog-faq-append';
import { updateWordPressPost } from '@/lib/wordpress-api';
import { updateOverviewSeoItem } from '@/lib/wordpress-api/meta';
import { NEO_PULSE_DEFAULT_FIELD_MAPPING } from '@/lib/content-generation/post-field-mapper';
import { buildFAQSchemaScriptFromEntries, parseFaqEntries } from '@/lib/faq-entries';
import { buildFaqPageSchemaJsonFromDetailsHtml } from '@/lib/content-generation/harness-upload-prep';
import { extractOriginFromSapTitle } from '@/lib/sap-origin-from-title';
import { postFieldsOriginAppliesForRow } from '@/lib/post-fields-origin-applies';
import { acfCompetitorAppliesForRow } from '@/lib/post-fields-competitor-applies';
import { addBulkSeoResearchArtifact } from '@/lib/bulk/bulk-wordpress-publish-artifacts';
import type { BulkFileManager } from '@/lib/bulk-file-manager';
import { logger } from "@/lib/logger";

const FAQ_PAGE_SCHEMA_META_KEY = 'neo_pulse_seo_schema_FAQPage';

export type SyncBulkRowAcfResult = {
  acfUpdatedList: string[] | undefined;
  contentForUpload: string;
  seoResearchJson: string;
  faqForAcf: string;
  faqEntries?: FaqEntry[];
  seoTitle?: string;
  metaDescription?: string;
  focusKeyword?: string;
};

export async function syncBulkRowAcfForPost(args: {
  options: BulkProcessingOptions;
  rowIndex: number;
  enrichedRow: CSVRow;
  row: CSVRow;
  markdownContent: string;
  generatedFiles: BulkGeneratedFile[];
  fileManager: BulkFileManager;
  timestamp: number;
  bulkPrimaryKw: string;
  postTitle: string;
  keywordData: KeywordData;
  excerpt: string;
  rankMeta: ReturnType<typeof resolveRedirectCsvFromKeywordResearch>;
  precomputedAcfSeoBundle: PrecomputedAcfSeoBundle | null;
  semrushCitationForAcf: string | null;
  intelligentMergeForAcf: IntelligentKeywordResearchMergeResult | null;
  semrushSnapshotForAcf: SemrushBulkEnrichmentResult | null;
  semrushKeywordsContext?: string;
  semrushScatterContext?: string;
  site: WordPressSite;
  sitemapType: 'post' | 'entity';
  entityEndpoint: string;
  postResult: { success: boolean; postId?: number; link?: string; status?: string };
  contractDestination: string | undefined;
  contentForUpload: string;
  slug: string | undefined;
  siteFeaturedImageId: number | undefined;
  siteIndex: number;
  blueprintResult: { title?: string };
  /** True when running in parallel with updateWordPressPost (body already stitched with FAQ). */
  skipBodyFaqUpdate?: boolean;
}): Promise<SyncBulkRowAcfResult> {
  const { options, rowIndex, enrichedRow, row, generatedFiles, fileManager, timestamp, bulkPrimaryKw, postTitle, keywordData, excerpt, rankMeta, precomputedAcfSeoBundle, semrushCitationForAcf, intelligentMergeForAcf, semrushSnapshotForAcf, semrushKeywordsContext, semrushScatterContext, site, sitemapType, entityEndpoint, postResult, contractDestination, slug, siteFeaturedImageId, siteIndex, blueprintResult, skipBodyFaqUpdate } = args;
  let { contentForUpload } = args;
            const entity = enrichedRow.entity && enrichedRow.entity.trim() && enrichedRow.entity.trim() !== 'N/A'
              ? enrichedRow.entity.trim()
              : undefined;
            let acfUpdatedList: string[] | undefined;
            const postTypeForAcf =
              entityEndpoint === 'posts'
                ? 'post'
                : entityEndpoint === 'pages'
                  ? 'page'
                  : entityEndpoint;

            const postLink =
              contractDestination ||
              (typeof postResult.link === 'string' && postResult.link.trim()
                ? postResult.link.trim()
                : `${String(site.siteUrl).replace(/\/$/, '')}/?p=${postResult.postId}`);

            const optimizedMetaBootstrap = buildOptimizedMetaFromKeywordResearch(
              rankMeta,
              postTitle,
              excerpt,
              bulkPrimaryKw,
              postLink,
              site.siteUrl
            );

            let seoResearchJson = '';
            let faqForAcfOut = '';
            let faqEntriesOut: FaqEntry[] | undefined;
            let seoTitleOut: string | undefined;
            let metaDescriptionOut: string | undefined;
            let focusKeywordOut: string | undefined;
            try {
              const existingAcfFields: Record<string, unknown> = {};
              const fieldMapping = { ...NEO_PULSE_DEFAULT_FIELD_MAPPING };
              const fieldNames = {
                dateModifier: fieldMapping.dateModifier,
                faq: fieldMapping.faq,
                promptModifier: fieldMapping.promptModifier,
                origin: fieldMapping.origin,
                competitor: 'competitor',
                keywordFocus: fieldMapping.keywordFocus,
                seoResearch: fieldMapping.seoResearch,
              };

              let faqForAcf = '';
              const semrushSeoExtras: Record<string, unknown> = {};
              if (semrushCitationForAcf) {
                semrushSeoExtras.semrush_primary_external_url = semrushCitationForAcf;
              }
              semrushSeoExtras.research_intent =
                intelligentMergeForAcf?.primaryIntent ?? keywordData.intent;
              {
                const ovAcf = safeTrimSemrushOverviewForAcf(semrushSnapshotForAcf?.keywordOverview);
                if (ovAcf !== undefined) {
                  semrushSeoExtras.semrush_keyword_overview = ovAcf;
                }
              }

              let visibleFaqEntries: FaqEntry[] | undefined;

              if (precomputedAcfSeoBundle) {
                seoResearchJson = patchPostLinkInSeoResearchJson(
                  precomputedAcfSeoBundle.seoResearchJson,
                  postLink,
                  site.siteUrl,
                  postTitle,
                  excerpt,
                  bulkPrimaryKw,
                  rankMeta
                );
                seoResearchJson = mergeSemrushFieldsIntoSeoResearchJson(
                  seoResearchJson,
                  semrushSeoExtras
                );
                faqForAcf = precomputedAcfSeoBundle.faqForAcf;
                visibleFaqEntries = resolveFaqEntriesForVisibleTable(
                  precomputedAcfSeoBundle.faqEntries
                );
              } else {
                const seoResearchObj: Record<string, unknown> = {
                  primary_keyword: bulkPrimaryKw || keywordData.keyword,
                  title: enrichedRow.title || blueprintResult.title,
                  generatedAt: new Date().toISOString(),
                  post_link: postLink,
                  seo_title: optimizedMetaBootstrap.neo_pulse_seo_title,
                  meta_description: optimizedMetaBootstrap.neo_pulse_seo_description,
                  focus_keyword: optimizedMetaBootstrap.neo_pulse_seo_focus_keyword,
                  optimizedMeta: {
                    neo_pulse_seo_title: optimizedMetaBootstrap.neo_pulse_seo_title,
                    neo_pulse_seo_description: optimizedMetaBootstrap.neo_pulse_seo_description,
                    neo_pulse_seo_focus_keyword: optimizedMetaBootstrap.neo_pulse_seo_focus_keyword,
                    neo_pulse_seo_canonical_url: optimizedMetaBootstrap.neo_pulse_seo_canonical_url,
                    neo_pulse_seo_robots: optimizedMetaBootstrap.neo_pulse_seo_robots,
                  },
                  ...semrushSeoExtras,
                };
                if (semrushKeywordsContext?.trim()) {
                  try {
                    seoResearchObj.semrush_keywords = JSON.parse(semrushKeywordsContext);
                  } catch {
                    seoResearchObj.semrush_keywords_raw = semrushKeywordsContext.slice(0, 8000);
                  }
                }
                if (semrushScatterContext?.trim()) {
                  try {
                    seoResearchObj.semrush_scatter = JSON.parse(semrushScatterContext);
                  } catch {
                    seoResearchObj.semrush_scatter_raw = semrushScatterContext.slice(0, 8000);
                  }
                }

                // No model call after create. Use CSV FAQ fields only when the harness bundle is missing.
                if (enrichedRow.faq && enrichedRow.faq.trim()) {
                  const parsed = parseFaqEntries(enrichedRow.faq.trim());
                  if (parsed.length > 0) {
                    visibleFaqEntries = parsed;
                    const napLocs = napLocationsFromSite(site);
                    faqForAcf = buildFAQSchemaScriptFromEntries(
                      parsed,
                      bulkPrimaryKw,
                      entity,
                      site.siteUrl,
                      napLocs
                    );
                    seoResearchObj.faq_entries = parsed.map((e) => ({
                      question: e.question,
                      answer: e.answer.slice(0, 2000),
                    }));
                  }
                }

                visibleFaqEntries = resolveFaqEntriesForVisibleTable(visibleFaqEntries);

                if (faqForAcf) {
                  seoResearchObj.faq_schema_ld_json = faqForAcf;
                }

                seoResearchJson = mergeSeoResearchWithMeta(
                  JSON.stringify(seoResearchObj),
                  optimizedMetaBootstrap,
                  bulkPrimaryKw
                );
              }

              // Safety stitch only: no intro model, no FAQ regeneration after create.
              const bodyHasFloFaq = contentForUpload
                .toLowerCase()
                .includes(`class="${FLO_FAQ_CLASS}"`);
              if (!skipBodyFaqUpdate && !bodyHasFloFaq && visibleFaqEntries?.length && contentForUpload.trim()) {
                options.onProgress?.(rowIndex, 0, 'Appending FAQ section to post body...');
                const appended = appendFaqSectionToPostHtml({
                  sourceHtml: contentForUpload,
                  entries: visibleFaqEntries,
                  introParagraph: '',
                });
                if (appended?.html) {
                  contentForUpload = ensureOpenAccordionFaqDetails(
                    upgradeLegacyFloFaqTableHtml(appended.html),
                  );
                  const faqBodyRes = await updateWordPressPost(
                    site.siteUrl,
                    site.username,
                    site.appPassword,
                    postResult.postId,
                    postTitle,
                    contentForUpload,
                    excerpt,
                    undefined,
                    postTypeForAcf,
                    siteFeaturedImageId,
                    undefined,
                    undefined,
                    slug,
                    entityEndpoint
                  );
                  if (!faqBodyRes?.success || faqBodyRes.contentSaveWarning?.trim()) {
                    throw new Error(
                      faqBodyRes?.contentSaveWarning?.trim() ||
                        faqBodyRes?.error?.trim() ||
                        `WordPress FAQ body update failed for post ${postResult.postId}`,
                    );
                  }
                }
              }

              faqForAcfOut = faqForAcf;
              faqEntriesOut = visibleFaqEntries;

              const acfMetaFields: Record<string, string> = {};
              acfMetaFields[fieldNames.dateModifier] = new Date().toISOString().split('T')[0];
              if (enrichedRow.prompt_modifier && enrichedRow.prompt_modifier.trim()) {
                acfMetaFields[fieldNames.promptModifier] = enrichedRow.prompt_modifier.trim();
              }
              const rowKeyword = enrichedRow.keyword?.trim() ?? '';
              if (acfCompetitorAppliesForRow(rowKeyword)) {
                if (enrichedRow.competitor?.trim()) {
                  acfMetaFields[fieldNames.competitor] = enrichedRow.competitor.trim();
                } else if (entity) {
                  acfMetaFields[fieldNames.competitor] = entity;
                }
                if (enrichedRow.competitor_fields?.trim()) {
                  acfMetaFields.competitor_fields = enrichedRow.competitor_fields.trim();
                }
              } else if (enrichedRow.service_area_fields && enrichedRow.service_area_fields.trim()) {
                acfMetaFields['service_area_fields'] = enrichedRow.service_area_fields.trim();
              }
              if (postFieldsOriginAppliesForRow(rowKeyword, sitemapType)) {
                const titleForAcfOrigin = (enrichedRow.title ?? postTitle ?? '').trim();
                const originFromTitle = extractOriginFromSapTitle(titleForAcfOrigin);
                if (enrichedRow.origin && enrichedRow.origin.trim() && enrichedRow.origin.trim() !== 'N/A') {
                  acfMetaFields[fieldNames.origin] = enrichedRow.origin.trim();
                } else if (originFromTitle) {
                  acfMetaFields[fieldNames.origin] = originFromTitle;
                } else if (entity) {
                  acfMetaFields[fieldNames.origin] = entity;
                }
              }

              const optimizedMetaForSync =
                parseOptimizedMetaFromSeoResearchJson(seoResearchJson) ?? optimizedMetaBootstrap;

              const acfWritePayload: Record<string, string> = { ...acfMetaFields };
              if (bulkPrimaryKw) {
                acfWritePayload[fieldNames.keywordFocus] = bulkPrimaryKw;
              }
              if (seoResearchJson) {
                acfWritePayload[fieldNames.seoResearch] = seoResearchJson;
              }
              if (faqForAcf) {
                acfWritePayload[fieldNames.faq] = faqForAcf;
              }
              // A5: persist FAQPage JSON-LD 1:1 from finalized on-page <details> accordions.
              const faqPageSchemaJson = buildFaqPageSchemaJsonFromDetailsHtml(contentForUpload);
              if (faqPageSchemaJson) {
                acfWritePayload[FAQ_PAGE_SCHEMA_META_KEY] = faqPageSchemaJson;
              }
              const mappedMetaFields = buildAcfPayload(
                fieldMapping,
                optimizedMetaForSync,
                bulkPrimaryKw,
                existingAcfFields as Record<string, unknown>,
                seoResearchJson,
                { includeSeoResearchInPayload: false },
              );
              for (const [key, value] of Object.entries(mappedMetaFields)) {
                if (value?.trim() && acfWritePayload[key] === undefined) {
                  acfWritePayload[key] = value;
                }
              }

              const seoResearchJsonForDownload = seoResearchJson;
              seoTitleOut = String(
                acfWritePayload.seo_title || optimizedMetaForSync?.neo_pulse_seo_title || postTitle,
              );
              metaDescriptionOut = String(
                acfWritePayload.meta_description ||
                  optimizedMetaForSync?.neo_pulse_seo_description ||
                  excerpt,
              );
              focusKeywordOut = String(acfWritePayload[fieldNames.keywordFocus] || bulkPrimaryKw);

              options.onProgress?.(
                rowIndex,
                0,
                `Syncing NEO Pulse SEO & fields for post ${postResult.postId}...`,
              );

              if (Object.keys(acfWritePayload).length > 0) {
                const pulseRes = await updateOverviewSeoItem(
                  site.siteUrl,
                  site.username,
                  site.appPassword,
                  {
                    postId: postResult.postId,
                    postType: postTypeForAcf,
                    postTypeEndpoint: entityEndpoint,
                    ...(skipBodyFaqUpdate
                      ? {}
                      : {
                          postTitle: acfWritePayload.seo_title || postTitle,
                          postExcerpt: acfWritePayload.meta_description || excerpt,
                        }),
                    acf: acfWritePayload,
                  },
                );
                if (pulseRes.ok) {
                  acfUpdatedList = Object.keys(acfWritePayload);
                  options.onProgress?.(
                    rowIndex,
                    0,
                    `NEO Pulse saved: ${acfUpdatedList.join(', ')}`,
                  );
                } else {
                  logger.warn(
                    `[Bulk Upload] NEO Pulse SEO sync failed for post ${postResult.postId}:`,
                    pulseRes.error,
                  );
                  options.onProgress?.(
                    rowIndex,
                    0,
                    `NEO Pulse sync failed: ${pulseRes.error || 'Unknown error'}`,
                  );
                }
              }

              addBulkSeoResearchArtifact({
                siteIndex,
                seoResearchJsonForDownload,
                enrichedRow,
                blueprintResult,
                timestamp,
                rowIndex,
                row,
                fileManager,
                generatedFiles,
              });
            } catch (seoError) {
              const errMsg = seoError instanceof Error ? seoError.message : String(seoError);
              logger.warn(`[Bulk Upload] NEO Pulse SEO sync warning for post ${postResult.postId}:`, seoError);
              options.onProgress?.(rowIndex, 0, `NEO Pulse SEO sync warning: ${errMsg}`);
            }
  return {
    acfUpdatedList,
    contentForUpload,
    seoResearchJson,
    faqForAcf: faqForAcfOut,
    faqEntries: faqEntriesOut,
    seoTitle: seoTitleOut,
    metaDescription: metaDescriptionOut,
    focusKeyword: focusKeywordOut,
  };
}
