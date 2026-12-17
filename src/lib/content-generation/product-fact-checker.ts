import { z } from "zod";
import type { WordPressSite } from "@/components/integrations/types";
import { parseModelJson } from "@/lib/model-json";
import { postOpenRouterAppChat } from "@/lib/openrouter-app-api";
import { openRouterMaxOutputTokens } from "@/lib/openrouter-stream-token-limits";
import { resolveOpenRouterApiKeyForHarness } from "@/lib/openrouter-api-key-resolve";
import { getResearchModel } from "@/lib/optimization-settings-storage";
import { resolvePageLocalContext } from "@/lib/content-optimization/page-local-context";
import {
  deletionBreaksSentence,
  deletionEmptiesTableCell,
} from "@/lib/content-generation/table-cell-fill";
import {
  buildFactCheckerExtractSystemPrompt,
  buildFactCheckerExtractUserPrompt,
  buildProductFactCheckerClaimsUser,
  buildProductFactCheckerSystemPrompt,
  getFactCheckerLatestYear,
} from "@/lib/content-generation/load-fact-checker-skill-prompt";
import { evidenceLinkMarkdown } from "@/lib/content-generation/fact-source-markdown-link";
import {
  NAP_AUDIT_STEP_LABEL,
  runNapAudit,
} from "@/lib/content-generation/nap-audit";
import { editRepeatedPassages } from "@/lib/content-generation/originality-passage-edit";
import {
  buildFactCheckQueriesFromClaims,
  fetchDfsGoogleSearchEvidenceForQueries,
} from "@/lib/content-generation/dfs-google-search-evidence";
import { DEEPSEEK_FLASH_MODEL } from "@/lib/global-agent-models";
import { isUnusableGoogleCitationUrl } from "@/lib/position-check/google-host";
import { logger } from "@/lib/logger";

export { FACT_SOURCE_ATTR } from "@/lib/content-generation/fact-source-markdown-link";
export { NAP_AUDIT_STEP_LABEL } from "@/lib/content-generation/nap-audit";

export const FACT_CHECKER_STEP_LABEL = "Facts, originality, and authority checker";
/** One rewrite after rejection, then soft-finish. Never abort the paid post. */
export const FACT_CHECK_REWRITE_ATTEMPTS = 2;
const FACT_CHECK_CALL_TIMEOUT_MS = 180_000;
/** Non-:online research model. Grounding comes from DataForSEO Google Organic SERP evidence. */
export const PRODUCT_FACT_CHECKER_MODEL = DEEPSEEK_FLASH_MODEL;
const EXTRACT_MAX_QUOTES = 2;

export type SavedFactClaim = {
  quote: string;
  sectionTitle?: string;
};

/** Aligns with skills/fact-checker rules; omit = delete when no competitive-neutral source. */
const VERDICTS = [
  "supported",
  "partially_supported",
  "contradicted",
  "omit",
  "improve",
] as const;

const ProductFactEditSchema = z.object({
  quote: z.string(),
  verdict: z.enum(VERDICTS),
  replacement: z.string(),
  anchor: z.string(),
  sourceUrl: z.string(),
  sourceTitle: z.string(),
  qualification: z.string(),
});

const ProductFactCheckerModelSchema = z.object({
  edits: z.array(ProductFactEditSchema),
  unhandledQuotes: z.array(z.string()),
});

export type ProductFactEdit = z.infer<typeof ProductFactEditSchema>;
export type ProductFactCheckerModel = z.infer<typeof ProductFactCheckerModelSchema>;

const PRODUCT_FACT_CHECK_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["edits", "unhandledQuotes"],
  properties: {
    edits: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "quote",
          "verdict",
          "replacement",
          "anchor",
          "sourceUrl",
          "sourceTitle",
          "qualification",
        ],
        properties: {
          quote: { type: "string" },
          verdict: { type: "string", enum: [...VERDICTS] },
          replacement: { type: "string" },
          anchor: { type: "string" },
          sourceUrl: { type: "string" },
          sourceTitle: { type: "string" },
          qualification: { type: "string" },
        },
      },
    },
    unhandledQuotes: { type: "array", items: { type: "string" } },
  },
} as const;

export function hostnameFromUrl(url: string): string {
  try {
    return new URL(url.trim().replace(/&amp;/gi, "&")).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

export function connectedSiteHost(siteUrl: string | undefined | null): string {
  if (!siteUrl?.trim()) return "";
  try {
    const base = siteUrl.startsWith("http") ? siteUrl : `https://${siteUrl}`;
    return new URL(base).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

export function isHttpUrl(url: string): boolean {
  try {
    const u = new URL(url.trim().replace(/&amp;/gi, "&"));
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

function stripHtmlToPlain(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();
}

export function buildMacroLocationFromSite(site?: WordPressSite | null): {
  name: string;
  siteUrl: string;
  city: string;
  state: string;
  country: string;
} {
  const locs = [...(site?.locations ?? []), ...(site?.napInfo?.locations ?? [])];
  const def = locs.find((l) => l.isDefault) ?? locs[0];
  const local = resolvePageLocalContext({
    keyword: "",
    site,
  });
  const city = (def?.city ?? local.primaryCity.split(",")[0] ?? "").trim();
  const state = (def?.state ?? "").trim();
  const country = (def?.country ?? "").trim();
  return {
    name: (site?.name ?? site?.napInfo?.name ?? "").trim(),
    siteUrl: (site?.siteUrl ?? "").trim(),
    city,
    state,
    country,
  };
}

function assertPlainFactText(label: string, value: string, quote: string): void {
  if (/[<>]/.test(value) || /\]\(https?:/i.test(value)) {
    throw new Error(
      `Fact checker failed: ${label} must be plain text, not HTML or a link (quote: ${quote.slice(0, 80)}).`,
    );
  }
}

/** Wrap the first occurrence of anchor inside replacement with a markdown evidence link. */
export function wrapAnchorInReplacement(
  replacement: string,
  anchor: string,
  sourceUrl: string,
  sourceTitle?: string,
): string {
  const a = anchor.trim();
  const href = sourceUrl.trim();
  if (!a || !href) {
    throw new Error(
      "Fact checker failed: evidence link needs a non-empty anchor and sourceUrl.",
    );
  }
  if (!isHttpUrl(href)) {
    throw new Error(
      "Fact checker failed: evidence link sourceUrl must be http(s).",
    );
  }
  const idx = replacement.indexOf(a);
  if (idx < 0) {
    throw new Error(
      `Fact checker failed: anchor "${a}" does not appear in replacement.`,
    );
  }
  const before = replacement.slice(0, idx);
  const after = replacement.slice(idx + a.length);
  return `${before}${evidenceLinkMarkdown({ href, anchor: a, sourceTitle })}${after}`;
}

/** Build the HTML replacement for one validated edit (improve has no citation). */
export function replacementHtmlForFactEdit(edit: ProductFactEdit): string {
  if (!edit.replacement) return "";
  if (edit.verdict === "improve") return edit.replacement;
  return wrapAnchorInReplacement(edit.replacement, edit.anchor, edit.sourceUrl, edit.sourceTitle);
}

export function validateProductFactEdit(
  edit: ProductFactEdit,
  clientHost: string,
): ProductFactEdit {
  const quote = edit.quote.trim();
  if (!quote) {
    throw new Error("Fact checker failed: edit quote is empty.");
  }
  const replacement = edit.replacement.trim();
  const sourceUrl = edit.sourceUrl.trim();
  const anchor = edit.anchor.trim();
  const qualification = edit.qualification.trim();

  if (edit.verdict === "improve") {
    if (!replacement) {
      throw new Error(
        `Fact checker failed: improve requires a non-empty replacement (quote: ${quote.slice(0, 80)}).`,
      );
    }
    if (sourceUrl || anchor) {
      throw new Error(
        `Fact checker failed: improve must not add a source or anchor (quote: ${quote.slice(0, 80)}).`,
      );
    }
    assertPlainFactText("replacement", replacement, quote);
    return {
      ...edit,
      quote,
      verdict: "improve",
      replacement,
      sourceUrl: "",
      anchor: "",
      qualification: "",
      sourceTitle: "",
    };
  }

  if (!replacement || edit.verdict === "omit") {
    if (replacement && edit.verdict === "omit") {
      throw new Error(
        `Fact checker failed: omit verdict must use empty replacement (quote: ${quote.slice(0, 80)}).`,
      );
    }
    if (sourceUrl || anchor) {
      throw new Error(
        `Fact checker failed: deleted claim must have empty sourceUrl and anchor (quote: ${quote.slice(0, 80)}).`,
      );
    }
    return {
      ...edit,
      quote,
      verdict: "omit",
      replacement: "",
      sourceUrl: "",
      anchor: "",
      qualification,
      sourceTitle: edit.sourceTitle.trim(),
    };
  }

  if (!isHttpUrl(sourceUrl)) {
    throw new Error(
      `Fact checker failed: kept claim requires an http(s) sourceUrl (quote: ${quote.slice(0, 80)}).`,
    );
  }
  const sourceHost = hostnameFromUrl(sourceUrl);
  if (!sourceHost) {
    throw new Error(
      `Fact checker failed: sourceUrl host is invalid (quote: ${quote.slice(0, 80)}).`,
    );
  }
  if (isUnusableGoogleCitationUrl(sourceUrl)) {
    throw new Error(
      `Fact checker failed: sourceUrl must be the real destination page, not a Google redirect or search URL (quote: ${quote.slice(0, 80)}).`,
    );
  }
  if (clientHost && sourceHost === clientHost) {
    throw new Error(
      `Fact checker failed: sourceUrl must not be the client site (quote: ${quote.slice(0, 80)}).`,
    );
  }
  if (!anchor) {
    throw new Error(
      `Fact checker failed: kept claim requires a non-empty anchor (quote: ${quote.slice(0, 80)}).`,
    );
  }
  if (!replacement.includes(anchor)) {
    throw new Error(
      `Fact checker failed: anchor must appear in replacement (quote: ${quote.slice(0, 80)}).`,
    );
  }
  assertPlainFactText("replacement", replacement, quote);
  assertPlainFactText("anchor", anchor, quote);
  if (/[[\]]/.test(anchor)) {
    throw new Error(
      `Fact checker failed: anchor must not contain brackets (quote: ${quote.slice(0, 80)}).`,
    );
  }
  if (edit.verdict === "partially_supported" && !qualification) {
    throw new Error(
      `Fact checker failed: partially_supported requires qualification (quote: ${quote.slice(0, 80)}).`,
    );
  }
  if (edit.verdict === "partially_supported" && !replacement.includes(qualification)) {
    throw new Error(
      `Fact checker failed: qualification must appear in replacement (quote: ${quote.slice(0, 80)}).`,
    );
  }

  return {
    ...edit,
    quote,
    replacement,
    sourceUrl,
    anchor,
    qualification,
    sourceTitle: edit.sourceTitle.trim(),
  };
}

/**
 * Apply validated edits to HTML. A quote must occur once unless replaceRepeatedQuotes
 * is set, in which case every identical copy receives the same replacement.
 * Empty replacement deletes the quote. Non-empty replacement inserts a markdown evidence link.
 */
export function applyProductFactCheckEdits(
  html: string,
  edits: ProductFactEdit[],
  opts?: { clientHost?: string; replaceRepeatedQuotes?: boolean },
): string {
  const clientHost = opts?.clientHost ?? "";
  let out = html;
  for (const raw of edits) {
    const edit = validateProductFactEdit(raw, clientHost);
    const occurrences = out.split(edit.quote).length - 1;
    if (occurrences < 1) {
      throw new Error(
        `Fact checker failed: quote not found in article: ${edit.quote.slice(0, 120)}`,
      );
    }
    if (occurrences > 1 && !opts?.replaceRepeatedQuotes) {
      throw new Error(
        `Fact checker failed: quote appears more than once: ${edit.quote.slice(0, 120)}`,
      );
    }
    if (!edit.replacement && deletionEmptiesTableCell(out, edit.quote)) {
      throw new Error(
        `Fact checker failed: empty replacement would blank a table cell (quote: ${edit.quote.slice(0, 80)}). Rewrite with a non-empty replacement that keeps the cell filled.`,
      );
    }
    if (!edit.replacement && deletionBreaksSentence(out, edit.quote)) {
      throw new Error(
        `Fact checker failed: empty replacement would leave a broken or truncated sentence (quote: ${edit.quote.slice(0, 80)}). Rewrite the full sentence cleanly instead of deleting a partial clause.`,
      );
    }
    const next = replacementHtmlForFactEdit(edit);
    out = out.split(edit.quote).join(next);
  }
  return out.replace(/[ \t]{2,}/g, " ");
}

/** Coerce an invalid edit to omit so the claim leaves and the post can finish. */
export function omitFactEdit(edit: ProductFactEdit): ProductFactEdit {
  return {
    ...edit,
    quote: String(edit.quote ?? "").trim(),
    verdict: "omit",
    replacement: "",
    sourceUrl: "",
    anchor: "",
    qualification: "",
    sourceTitle: String(edit.sourceTitle ?? "").trim(),
  };
}

/**
 * Soft-finish: apply valid edits; coerce invalid ones to omit (delete that quote).
 * Skips quotes missing from HTML. Repeated quotes get the same replacement.
 * Never throws for rewriteable claim shape errors.
 */
export function softFinishProductFactCheckEdits(
  html: string,
  edits: ProductFactEdit[],
  clientHost = "",
): string {
  const safe: ProductFactEdit[] = [];
  for (const raw of edits) {
    const quote = String(raw.quote ?? "").trim();
    if (!quote) continue;
    try {
      safe.push(validateProductFactEdit(raw, clientHost));
    } catch {
      safe.push(omitFactEdit({ ...raw, quote }));
    }
  }
  if (safe.length === 0) return html;

  let out = html;
  for (const edit of safe) {
    const occurrences = out.split(edit.quote).length - 1;
    if (occurrences < 1) continue;
    if (!edit.replacement && (deletionEmptiesTableCell(out, edit.quote) || deletionBreaksSentence(out, edit.quote))) {
      continue;
    }
    try {
      const next = replacementHtmlForFactEdit(edit);
      out = out.split(edit.quote).join(next);
    } catch {
      if (deletionEmptiesTableCell(out, edit.quote) || deletionBreaksSentence(out, edit.quote)) continue;
      out = out.split(edit.quote).join("");
    }
  }
  return out.replace(/[ \t]{2,}/g, " ");
}

function factCheckErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function isRewriteableFactCheckError(err: unknown): boolean {
  if (err instanceof Error && err.name === "AbortError") return false;
  const msg = factCheckErrorMessage(err);
  if (msg.includes("API key is not configured")) return false;
  if (msg.includes("SKILL.md") || msg.includes("fact-check-rules.md")) return false;
  return (
    msg.startsWith("Fact checker failed:") ||
    msg.startsWith("Invalid product fact checker JSON:")
  );
}

const ExtractQuotesSchema = z.object({
  quotes: z.array(z.string()),
});

const EXTRACT_QUOTES_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["quotes"],
  properties: {
    quotes: { type: "array", items: { type: "string" }, maxItems: EXTRACT_MAX_QUOTES },
  },
} as const;

function finishWithNapAudit(args: {
  html: string;
  site?: WordPressSite | null;
  currentPageUrl?: string;
  onProgress?: (message: string) => void;
}): string {
  return runNapAudit({
    html: args.html,
    site: args.site,
    currentPageUrl: args.currentPageUrl,
    onProgress: args.onProgress,
  });
}

function normalizeSavedClaims(claims: SavedFactClaim[] | string[] | undefined): SavedFactClaim[] {
  if (!claims?.length) return [];
  const out: SavedFactClaim[] = [];
  const seen = new Set<string>();
  for (const item of claims) {
    const quote = typeof item === "string" ? item.trim() : String(item?.quote ?? "").trim();
    if (!quote || seen.has(quote)) continue;
    seen.add(quote);
    out.push({
      quote,
      sectionTitle: typeof item === "string" ? undefined : item.sectionTitle?.trim() || undefined,
    });
  }
  return out;
}

/** Research model: at most two exact material quotes from one finished section. */
export async function extractSectionMaterialClaims(input: {
  sectionHtml: string;
  sectionTitle?: string;
  siteId?: string | null;
  apiKey?: string;
  signal?: AbortSignal;
}): Promise<SavedFactClaim[]> {
  const plain = stripHtmlToPlain(input.sectionHtml ?? "");
  if (!plain) return [];
  const apiKey = input.apiKey?.trim() || (await resolveOpenRouterApiKeyForHarness());
  const model = getResearchModel(input.siteId ?? undefined);
  const { content } = await postOpenRouterAppChat({
    apiKey,
    model,
    system: buildFactCheckerExtractSystemPrompt(),
    user: buildFactCheckerExtractUserPrompt(plain, input.sectionTitle),
    maxTokens: openRouterMaxOutputTokens(),
    signal: input.signal,
    temperature: 0,
    responseFormat: {
      type: "json_schema",
      json_schema: {
        name: "fact_checker_section_quotes",
        strict: false,
        schema: EXTRACT_QUOTES_SCHEMA,
      },
    },
  });
  let parsed: { quotes?: string[] };
  try {
    parsed = parseModelJson(content, ExtractQuotesSchema, "fact checker extract");
  } catch {
    return [];
  }
  const title = input.sectionTitle?.trim() || undefined;
  return normalizeSavedClaims(
    (parsed.quotes ?? [])
      .map((q) => String(q ?? "").trim())
      .filter((q) => q && plain.includes(q))
      .slice(0, EXTRACT_MAX_QUOTES)
      .map((quote) => ({ quote, sectionTitle: title })),
  );
}

/** Drop quotes that no longer appear in the article HTML. */
export function filterClaimsPresentInHtml(
  html: string,
  claims: SavedFactClaim[],
): SavedFactClaim[] {
  return claims.filter((c) => c.quote && html.includes(c.quote));
}

function isFactCheckSkipSectionTitle(title: string): boolean {
  const t = title.trim().toLowerCase();
  if (!t) return false;
  if (t === "faq" || t.startsWith("faq ")) return true;
  if (t.includes("research") && t.includes("fact")) return true;
  if (t === "research" || t === "our research") return true;
  if (t === "overview" || t === "answer") return true;
  return false;
}

/**
 * Auto SEO volume: extract up to two material quotes per H2 (and FAQ), not two for the whole article.
 * Pass the result as savedClaims into runProductFactChecker.
 */
export async function collectMaterialClaimsFromArticleHtml(input: {
  html: string;
  siteId?: string | null;
  apiKey?: string;
  signal?: AbortSignal;
  onProgress?: (message: string) => void;
}): Promise<SavedFactClaim[]> {
  const html = input.html?.trim() ?? "";
  if (!html) return [];

  const { splitHtmlBodyIntoH2PassageSections } = await import(
    "@/lib/overview/overview-blog-passage-sections"
  );
  const { stripTrailingFaqSection } = await import(
    "@/lib/overview/overview-blog-faq-append"
  );

  const withoutFaq = stripTrailingFaqSection(html);
  const faqHtml =
    withoutFaq.length < html.length ? html.slice(withoutFaq.length).trim() : "";
  const parsed = splitHtmlBodyIntoH2PassageSections(withoutFaq);

  const jobs: Array<{ title: string; sectionHtml: string }> = [];
  if (parsed.leadingHtml.trim().length >= 80) {
    jobs.push({ title: "Introduction", sectionHtml: parsed.leadingHtml });
  }
  for (const sec of parsed.sections) {
    if (isFactCheckSkipSectionTitle(sec.title)) continue;
    const sectionHtml = `${sec.h2OpenTag}${sec.title}</h2>\n${sec.bodyHtml}`.trim();
    if (sectionHtml.length < 40) continue;
    jobs.push({ title: sec.title || `Section ${sec.index + 1}`, sectionHtml });
  }
  if (faqHtml.trim()) {
    jobs.push({ title: "FAQ", sectionHtml: faqHtml });
  }
  if (jobs.length === 0) {
    jobs.push({ title: "Article", sectionHtml: html });
  }

  const out: SavedFactClaim[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < jobs.length; i += 1) {
    const job = jobs[i]!;
    input.onProgress?.(
      `${FACT_CHECKER_STEP_LABEL}: Collecting claims ${i + 1}/${jobs.length}`,
    );
    let quotes: SavedFactClaim[] = [];
    try {
      quotes = await extractSectionMaterialClaims({
        sectionHtml: job.sectionHtml,
        sectionTitle: job.title,
        siteId: input.siteId,
        apiKey: input.apiKey,
        signal: input.signal,
      });
    } catch (err) {
      if (input.signal?.aborted) throw err;
      logger.warn(
        `[ProductFactChecker] Claim extract failed for "${job.title}" (continuing):`,
        err instanceof Error ? err.message : String(err),
      );
      continue;
    }
    for (const q of quotes) {
      if (!q.quote || seen.has(q.quote)) continue;
      seen.add(q.quote);
      out.push(q);
    }
  }
  return filterClaimsPresentInHtml(html, out);
}

export async function runProductFactChecker(input: {
  html: string;
  site?: WordPressSite | null;
  keyword?: string;
  title?: string;
  currentPageUrl?: string;
  /** Quotes already saved by the research model per section. Required for Blog Studio / Optimize. */
  savedClaims?: SavedFactClaim[] | string[];
  onProgress?: (message: string) => void;
  signal?: AbortSignal;
}): Promise<string> {
  const html = input.html?.trim() ? input.html : "";
  if (!html) return html;

  const finish = (nextHtml: string) =>
    finishWithNapAudit({
      html: nextHtml,
      site: input.site,
      currentPageUrl: input.currentPageUrl,
      onProgress: input.onProgress,
    });

  try {
    return await runProductFactCheckerInner(input, html, finish);
  } catch (err) {
    if (input.signal?.aborted) throw err;
    if (err instanceof Error && err.name === "AbortError") throw err;
    logger.warn(
      "[ProductFactChecker] Unexpected error; finishing post with current HTML:",
      err instanceof Error ? err.message : String(err),
    );
    return finish(html);
  }
}

async function runProductFactCheckerInner(
  input: {
    site?: WordPressSite | null;
    keyword?: string;
    title?: string;
    currentPageUrl?: string;
    savedClaims?: SavedFactClaim[] | string[];
    onProgress?: (message: string) => void;
    signal?: AbortSignal;
  },
  html: string,
  finish: (nextHtml: string) => Promise<string> | string,
): Promise<string> {
  if (!stripHtmlToPlain(html)) return finish(html);

  const macro = buildMacroLocationFromSite(input.site);
  const clientHost = connectedSiteHost(macro.siteUrl || input.site?.siteUrl);
  const apiKey = await resolveOpenRouterApiKeyForHarness();

  input.onProgress?.(`${FACT_CHECKER_STEP_LABEL}: Removing repeated explanations`);
  let workingHtml = html;
  try {
    workingHtml = await editRepeatedPassages({
      html,
      apiKey,
      siteId: input.site?.id,
      signal: input.signal,
    });
  } catch (err) {
    if (input.signal?.aborted) throw err;
  }

  const finishWorking = (nextHtml: string) => finish(nextHtml);

  let claims = filterClaimsPresentInHtml(workingHtml, normalizeSavedClaims(input.savedClaims));
  if (input.savedClaims === undefined) {
    input.onProgress?.(`${FACT_CHECKER_STEP_LABEL}: Reviewing content`);
    try {
      claims = await collectMaterialClaimsFromArticleHtml({
        html: workingHtml,
        siteId: input.site?.id,
        apiKey,
        signal: input.signal,
        onProgress: input.onProgress,
      });
      claims = filterClaimsPresentInHtml(workingHtml, claims);
    } catch (err) {
      if (input.signal?.aborted) throw err;
      logger.warn(
        "[ProductFactChecker] Claim collection failed; finishing post without claim edits:",
        err instanceof Error ? err.message : String(err),
      );
      return finishWorking(workingHtml);
    }
  }
  if (claims.length === 0) return finishWorking(workingHtml);

  const quoteList = claims.map((c) => c.quote);
  const system = buildProductFactCheckerSystemPrompt();
  let rejection = "";
  let lastEdits: ProductFactEdit[] | null = null;

  input.onProgress?.(`${FACT_CHECKER_STEP_LABEL}: Gathering DataForSEO search evidence`);
  const dfsQueries = buildFactCheckQueriesFromClaims(quoteList, {
    keyword: input.keyword,
    city: macro.city,
    maxQueries: 4,
    latestYear: getFactCheckerLatestYear(),
  });
  const dfsEvidence = await fetchDfsGoogleSearchEvidenceForQueries({
    queries: dfsQueries,
    site: input.site,
    excludeHost: clientHost || undefined,
    maxResults: 8,
  });

  for (let attempt = 1; attempt <= FACT_CHECK_REWRITE_ATTEMPTS; attempt++) {
    input.onProgress?.(
      attempt === 1 ? FACT_CHECKER_STEP_LABEL : `${FACT_CHECKER_STEP_LABEL}: rewriting quotes`,
    );
    try {
      const timeout = AbortSignal.timeout(FACT_CHECK_CALL_TIMEOUT_MS);
      const signal = input.signal ? AbortSignal.any([input.signal, timeout]) : timeout;
      const { content } = await postOpenRouterAppChat({
        apiKey,
        model: PRODUCT_FACT_CHECKER_MODEL,
        system,
        user: buildProductFactCheckerClaimsUser({
          quotes: quoteList,
          macro,
          keyword: input.keyword,
          title: input.title,
          rejection,
          searchEvidence: dfsEvidence.formattedBlock,
        }),
        maxTokens: openRouterMaxOutputTokens(),
        signal,
        reasoning: { effort: "none", exclude: true },
        responseFormat: {
          type: "json_schema",
          json_schema: {
            name: "product_fact_checker",
            strict: false,
            schema: PRODUCT_FACT_CHECK_SCHEMA,
          },
        },
      });
      const parsed = parseModelJson(content, ProductFactCheckerModelSchema, "product fact checker");
      const edits = assertProductFactCheckerModel(parsed);
      lastEdits = edits;
      const present = edits.filter((e) => workingHtml.includes(e.quote.trim()));
      if (present.length === 0) return finishWorking(workingHtml);
      // Soft-finish only: never throw the paid post on a bad omit / broken sentence.
      return finishWorking(
        softFinishProductFactCheckEdits(workingHtml, present, clientHost),
      );
    } catch (err) {
      if (input.signal?.aborted) throw err;
      if (err instanceof Error && err.name === "AbortError") {
        logger.warn("[ProductFactChecker] Timed out waiting for web fact check.");
        return finishWorking(workingHtml);
      }
      if (!isRewriteableFactCheckError(err)) {
        logger.warn("[ProductFactChecker] Non-rewriteable error:", factCheckErrorMessage(err));
        return finishWorking(workingHtml);
      }
      rejection = factCheckErrorMessage(err);
      logger.warn("[ProductFactChecker] Rewriteable fact-check error:", rejection);
    }
  }

  // Never gate the blog: omit unverified / invalid claims and finish the post.
  input.onProgress?.(`${FACT_CHECKER_STEP_LABEL}: omitting unverified claims`);
  if (!lastEdits || lastEdits.length === 0) return finishWorking(workingHtml);
  return finishWorking(softFinishProductFactCheckEdits(workingHtml, lastEdits, clientHost));
}

/** Reject non-empty unhandledQuotes; return edits for apply. */
export function assertProductFactCheckerModel(
  parsed: ProductFactCheckerModel,
): ProductFactEdit[] {
  const unhandled = (parsed.unhandledQuotes ?? [])
    .map((q) => String(q ?? "").trim())
    .filter(Boolean);
  if (unhandled.length > 0) {
    throw new Error(
      `Fact checker failed: ${unhandled.length} material claim(s) were left unhandled.`,
    );
  }
  return parsed.edits ?? [];
}
