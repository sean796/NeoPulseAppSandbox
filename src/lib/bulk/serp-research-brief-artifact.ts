import type { SeoContentBriefV1 } from "@/lib/overview-seo-content-brief";
import { slugifyFocusKeywordToRelativePath } from "@/lib/pulse-redirect-redirect-csv";
import type { AgentRunStepOutputFileRef, AgentRunStepOutputSnapshot } from "@/lib/agent-runs/step-output-types";
import { fetchAppApiText } from "@/lib/proxy-fetch-text";

export type SerpResearchBriefArtifactPayload = SeoContentBriefV1 & {
  serpStoredFile?: string | null;
};

export function serpResearchKeywordSlug(keyword: string): string {
  const slug = slugifyFocusKeywordToRelativePath(keyword.trim());
  return slug?.replace(/^\/+|\/+$/g, "") || "keyword";
}

export function serpResearchBriefArtifactName(keyword: string): string {
  return `serp-research-brief-${serpResearchKeywordSlug(keyword)}.json`;
}

function isSerpResearchArtifactName(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    lower.includes("serp-research-brief")
    || lower.includes("seo_research_brief")
    || lower.includes("seo-research-brief")
  );
}

function fileNameMatchesKeyword(fileName: string, keyword: string): boolean {
  const slug = serpResearchKeywordSlug(keyword);
  if (!slug) return false;
  return fileName.toLowerCase().includes(slug);
}

export function collectSerpResearchFileRefs(
  outputs: AgentRunStepOutputSnapshot[],
): AgentRunStepOutputFileRef[] {
  const refs: AgentRunStepOutputFileRef[] = [];
  for (const output of outputs) {
    for (const ref of output.fileRefs ?? []) {
      if (isSerpResearchArtifactName(ref.name)) refs.push(ref);
    }
  }
  return refs;
}

export function findSerpResearchFileRef(
  outputs: AgentRunStepOutputSnapshot[],
  keyword: string,
): AgentRunStepOutputFileRef | undefined {
  const kw = keyword.trim();
  if (!kw) return undefined;
  return [...collectSerpResearchFileRefs(outputs)]
    .reverse()
    .find((ref) => fileNameMatchesKeyword(ref.name, kw));
}

export async function loadSerpResearchBriefFromOutputs(
  outputs: AgentRunStepOutputSnapshot[],
  keyword: string,
): Promise<{ brief: SeoContentBriefV1; storedFile: string | null; sourceUrl: string } | null> {
  const ref = findSerpResearchFileRef(outputs, keyword);
  if (!ref?.url?.trim()) return null;
  try {
    const text = await fetchAppApiText(ref.url);
    const parsed = JSON.parse(text) as SerpResearchBriefArtifactPayload;
    const brief = normalizeSeoContentBrief(parsed);
    if (!brief) return null;
    const storedFile =
      typeof parsed.serpStoredFile === "string" && parsed.serpStoredFile.trim()
        ? parsed.serpStoredFile.trim()
        : null;
    return { brief, storedFile, sourceUrl: ref.url };
  } catch {
    return null;
  }
}

function emptyDataforseo(): SeoContentBriefV1["dataforseo"] {
  return {
    seedKeyword: null,
    organic: [],
    peopleAlsoAsk: [],
    peopleAlsoSearchPhrases: [],
    relatedSearches: [],
    refinementChips: [],
    popularProducts: [],
  };
}

function emptyGsc(pageUrl = ""): SeoContentBriefV1["gsc"] {
  return { pageUrl, queries: [] };
}

function emptySemrush(): SeoContentBriefV1["semrush"] {
  return {
    urlOrganicKeywords: [],
    phraseRelatedKeywords: [],
    urlOrganicUrls: [],
    phraseRelatedUrls: [],
    phraseOrganicUrls: [],
    externalSemrushUrls: [],
  };
}

function pickFocusKeyword(raw: Record<string, unknown>): string {
  const candidates = [
    raw.focusKeyword,
    raw.focus_keyword,
    raw.primary_keyword,
    raw.keyword_focus,
    raw.keyword,
    (raw.optimizedMeta as Record<string, unknown> | undefined)?.neo_pulse_seo_focus_keyword,
  ];
  for (const value of candidates) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function isSubstantiveObject(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  return Object.keys(value as object).length > 0;
}

/**
 * Normalize WordPress-saved or Creator Studio seo_research JSON into SeoContentBriefV1.
 * Accepts camelCase briefs and WP shapes with primary_keyword / optimizedMeta / title.
 */
export function normalizeSeoContentBrief(raw: unknown): SeoContentBriefV1 | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const focusKeyword = pickFocusKeyword(obj);
  const hasNestedBrief =
    isSubstantiveObject(obj.dataforseo) ||
    isSubstantiveObject(obj.gsc) ||
    isSubstantiveObject(obj.semrush) ||
    isSubstantiveObject(obj.llmAudit) ||
    isSubstantiveObject(obj.queryFanout) ||
    isSubstantiveObject(obj.optimizedMeta) ||
    Array.isArray(obj.faq_entries);
  if (!focusKeyword && !hasNestedBrief && !String(obj.title ?? "").trim()) {
    return null;
  }

  const pageUrl =
    (typeof obj.pageUrl === "string" && obj.pageUrl.trim()) ||
    (typeof obj.post_link === "string" && obj.post_link.trim()) ||
    "";
  const generatedAt =
    (typeof obj.generatedAt === "string" && obj.generatedAt.trim()) ||
    new Date().toISOString();
  const dataforseo =
    obj.dataforseo && typeof obj.dataforseo === "object"
      ? ({ ...emptyDataforseo(), ...(obj.dataforseo as SeoContentBriefV1["dataforseo"]) } as SeoContentBriefV1["dataforseo"])
      : emptyDataforseo();
  if (!dataforseo.seedKeyword && focusKeyword) {
    dataforseo.seedKeyword = focusKeyword;
  }
  const gsc =
    obj.gsc && typeof obj.gsc === "object"
      ? ({ ...emptyGsc(pageUrl), ...(obj.gsc as SeoContentBriefV1["gsc"]) } as SeoContentBriefV1["gsc"])
      : emptyGsc(pageUrl);
  const semrush =
    obj.semrush && typeof obj.semrush === "object"
      ? ({ ...emptySemrush(), ...(obj.semrush as SeoContentBriefV1["semrush"]) } as SeoContentBriefV1["semrush"])
      : emptySemrush();

  const brief: SeoContentBriefV1 = {
    version: 1,
    generatedAt,
    focusKeyword: focusKeyword || String(obj.title ?? "").trim() || "topic",
    pageUrl,
    dataforseo,
    gsc,
    semrush,
  };
  if (obj.llmAudit && typeof obj.llmAudit === "object") {
    brief.llmAudit = obj.llmAudit as SeoContentBriefV1["llmAudit"];
  }
  if (obj.queryFanout && typeof obj.queryFanout === "object") {
    brief.queryFanout = obj.queryFanout as SeoContentBriefV1["queryFanout"];
  }
  if (Array.isArray(obj.firstPartyClaims)) {
    brief.firstPartyClaims = obj.firstPartyClaims as SeoContentBriefV1["firstPartyClaims"];
  }
  return brief;
}

export function parseSeoContentBriefFromRow(row: { seo_research?: string }): SeoContentBriefV1 | null {
  const raw = row.seo_research?.trim();
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    return normalizeSeoContentBrief(parsed);
  } catch {
    // Substantive non-JSON markdown/text brief still counts as present research.
    if (raw.length >= 40) {
      return {
        version: 1,
        generatedAt: new Date().toISOString(),
        focusKeyword: "topic",
        pageUrl: "",
        dataforseo: emptyDataforseo(),
        gsc: emptyGsc(),
        semrush: emptySemrush(),
      };
    }
    return null;
  }
}

export function serializeSerpResearchBriefArtifact(
  brief: SeoContentBriefV1,
  storedFile: string | null,
): string {
  const payload: SerpResearchBriefArtifactPayload = {
    ...brief,
    serpStoredFile: storedFile,
  };
  return JSON.stringify(payload, null, 2);
}
