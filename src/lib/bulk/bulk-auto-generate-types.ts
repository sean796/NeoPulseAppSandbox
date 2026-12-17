import type { WordPressSite } from '@/components/integrations/types';
import type { BulkGeneratedFile } from '@/lib/bulk-file-manager';
import type { RunHistoryEntry } from '@/hooks/content-optimization/use-optimization-state';
import type { SapMapsMediaBank } from '@/lib/bulk/sap-maps-media-bank';
import type { PeerFeaturedImageReportCollector } from '@/lib/bulk/peer-featured-image-report';
import type { PeerFeaturedLibraryCsvFile } from '@/lib/overview/sap-peer-featured-image-search';
import type { AgentRunStepOutputSnapshot } from '@/lib/agent-runs/step-output-types';
import type { SeoContentBriefV1 } from '@/lib/overview-seo-content-brief';
import type { HarnessSectionTokenUsage } from '@/lib/bulk/harness-section-max-tokens';
import type { SemrushBulkEnrichmentResult } from '@/lib/wordpress-api/semrush';
import type { ExtraTextInventoryLinkRow } from '@/lib/content-generation/extra-text-inventory-links';
import type { IntelligentKeywordResearchMergeResult } from '@/lib/bulk/intelligent-keyword-research-merge';

export type WordPressPostDestination = 'wordpress' | 'local' | 'direct';

/** Default export destinations shown in bulk WordPress posting UI. */
export const BULK_POST_DESTINATION_CHOICES: WordPressPostDestination[] = [
  'wordpress',
  'local',
];

/** Blog import tab: upload as-is to WordPress (direct) or local content + meta JSON only. */
export const BLOG_IMPORT_POST_DESTINATION_CHOICES: WordPressPostDestination[] = [
  'direct',
  'local',
];

export const WORDPRESS_POST_DESTINATION_SHORT: Record<WordPressPostDestination, string> = {
  wordpress: 'WordPress',
  local: 'Local files',
  direct: 'Direct',
};

export const WORDPRESS_POST_DESTINATION_LONG: Record<WordPressPostDestination, string> = {
  wordpress: 'Post to WordPress',
  local: 'Local only (files)',
  direct: 'Direct',
};

export interface WordPressPostingOptions {
  enabled: boolean;
  site: WordPressSite;
  sitemapType: 'post' | 'entity';
  frequency: 'immediately' | 'daily' | 'weekly' | 'monthly' | 'custom' | 'everyNDays';
  customInterval?: number;
  customStaggerOptimized?: boolean;
  dayOfWeek?: number;
  startDate: Date;
  startTime: string;
  totalRows: number;
  sites?: Array<{
    site: WordPressSite;
    sitemapType: 'post' | 'entity';
  }>;
  useCsvPublishDates?: boolean;
  postDestination?: WordPressPostDestination;
  headerPostDestination?: WordPressPostDestination;
  scheduleOccupancy?: import('@/lib/bulk-schedule-gap').ScheduleOccupancy;
  useGapScheduling?: boolean;
  gapDatesBySlot?: Date[];
  draftOnly?: boolean;
  publishDays?: number[];
  /**
   * When set, `startTime` is wall clock in this IANA zone for times-per-month schedules.
   * Package fill uses America/Edmonton so early local slots stay on the target calendar day.
   */
  timeZone?: string;
  /** wp/v2/posts, pages, or custom CPT endpoint (e.g. service-area, location). */
  wordpressRestEndpoint?: string;
}

export type BulkRowPublishedPayload = {
  rowIndex: number;
  site: WordPressSite;
  postId: number;
  link?: string;
  title: string;
  excerpt: string;
  htmlContent: string;
  seoTitle?: string;
  metaDescription?: string;
  focusKeyword?: string;
  faqEntries?: import('@/lib/faq-entries').FaqEntry[];
  faqSchemaJsonLd?: string;
  seoResearchJson?: string;
  acfUpdated?: string[];
};

export type BulkHarnessSectionPayload = {
  rowIndex: number;
  sectionIndex: number;
  totalSections: number;
  title: string;
  phase: 'start' | 'progress' | 'done';
  markdownSlice?: string;
  truncated?: boolean;
};

export interface BulkProcessingOptions {
  apiKey: string;
  openRouterApiKey: string;
  openRouterOnly?: boolean;
  blogImportSourceFile?: File | null;
  blogImportForm?: {
    focusKeyword: string;
    titleOverride: string;
    featuredImageMode: 'y' | 'n' | 'google-maps';
    entity: string;
  };
  selectedModel?: string;
  temperature?: number;
  maxTokens?: number;
  topP?: number;
  flowPurpose?: string;
  featuredImageType?: 'ai-generated' | 'google-maps';
  wordPressPosting?: WordPressPostingOptions;
  headerPostDestination?: WordPressPostDestination;
  useEntitySitemapTemplate?: boolean;
  linkPrefetchPromise?: Promise<void>;
  googleMapsImagePromise?: Promise<void>;
  googleMapsImageSerpLocation?: string;
  /**
   * Featured image lane started at t=0 (AI or Google Maps persist).
   * Content/media and WordPress publish await this so image work never blocks research or section writing.
   */
  prestartedFeaturedImagePromise?: Promise<void>;
  prestartedGeneratedFiles?: import("@/lib/bulk-file-manager").BulkGeneratedFile[];
  /** SEO warehouse + Hunter Douglas repo block started at t=0 in parallel with research. */
  prestartedWarehousePromise?: Promise<string>;
  wordPressPostsByKeyword?: Map<
    string,
    Array<{
      id: number;
      slug: string;
      title: string;
      excerpt: string;
      link: string;
      date_gmt: string;
      collection?: string;
      postType?: string;
    }>
  >;
  onProgress?: (rowIndex: number, totalRows: number, status: string) => void;
  onRowComplete?: (rowIndex: number, files: BulkGeneratedFile[]) => void;
  onRowPublished?: (payload: BulkRowPublishedPayload) => void;
  onError?: (rowIndex: number, error: Error) => void;
  onAppendHistory?: (entry: RunHistoryEntry) => void;
  onHarnessSection?: (payload: BulkHarnessSectionPayload) => void;
  onHarnessTokenUsage?: (usage: HarnessSectionTokenUsage) => void;
  /** When true, write harness sections one at a time. Default Studio path uses Promise.all. */
  sequentialHarnessSections?: boolean;
  siteSummary?: string;
  /** neo-pulse-seo-data warehouse block loaded before rewrite (mandatory Opt/Creator path). */
  clientSeoWarehouseBlock?: string;
  optionalPrompt?: string;
  portfolioBlockedHosts?: string[];
  bulkScheduleSlotIndex?: number;
  sapMapsMediaBank?: SapMapsMediaBank;
  sapMapsEntityRowCounts?: Map<string, number>;
  peerSites?: WordPressSite[];
  peerFeaturedReport?: PeerFeaturedImageReportCollector;
  onPeerFeaturedCsv?: (file: PeerFeaturedLibraryCsvFile) => void;
  wordPressPagesForOfferTable?: ExtraTextInventoryLinkRow[];
  reservedUploadSlugsBySite?: Map<string, Set<string>>;
  workflowSerpResearch?: {
    outputs?: AgentRunStepOutputSnapshot[];
    getOutputs?: () => AgentRunStepOutputSnapshot[] | undefined;
    commitBrief?: (
      keyword: string,
      brief: SeoContentBriefV1,
      storedFile: string | null,
    ) => Promise<void>;
  };
  workflowDfsArticleAudit?: {
    outputs?: AgentRunStepOutputSnapshot[];
    getOutputs?: () => AgentRunStepOutputSnapshot[] | undefined;
  };
  skipWikipediaLookup?: boolean;
  /** Caller runs one AISEO audit over every created post after the batch, so rows must not start their own. */
  skipRowAiseoAudit?: boolean;
  updateTargetPostId?: number;
  optimizePreserveTitle?: string;
  optimizePreserveSlug?: string;
  forbiddenLiveH2s?: string[];
}

export interface BulkProcessingResult {
  success: boolean;
  totalRows: number;
  completedRows: number;
  failedRows: number;
  files: BulkGeneratedFile[];
  errors: Array<{ rowIndex: number; error: string }>;
}

/** Passed from bulk hook when Semrush + intelligent merge already ran alongside DFS. */
export type PrefetchedBulkKeywordResearch = {
  semrush: SemrushBulkEnrichmentResult;
  primaryExternalCitationUrl: string | null;
  intelligentMerge: IntelligentKeywordResearchMergeResult | null;
};
