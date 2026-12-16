import type { WordPressSite } from "@/components/integrations/types";
import { fetchSerpOrganicForQuery } from "@/lib/llm-audit/fetch-seo-content-brief-wave";
import {
  isUnusableGoogleCitationUrl,
  resolveCitationUrlFromSerpFields,
} from "@/lib/position-check/google-host";

export type DfsGoogleOrganicItem = {
  rank: number;
  title: string;
  url: string;
  domain: string;
  description: string;
};

export type DfsGooglePaaItem = {
  question: string;
  answer: string;
  url?: string;
};

export type DfsGoogleSearchEvidenceResult = {
  query: string;
  items: DfsGoogleOrganicItem[];
  paa: DfsGooglePaaItem[];
  featuredSnippet: string | null;
  urls: string[];
  formattedBlock: string;
};

function normalizeHost(url: string): string {
  try {
    return new URL(url.trim()).hostname.replace(/^www\./i, "").toLowerCase();
  } catch {
    return "";
  }
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

/**
 * Extract top organic results, People Also Ask, and featured snippet from a raw DataForSEO SERP dump JSON.
 */
export function extractDfsGoogleSearchItems(
  serpDumpJson: unknown,
  opts?: { maxResults?: number; excludeHost?: string },
): {
  items: DfsGoogleOrganicItem[];
  paa: DfsGooglePaaItem[];
  featuredSnippet: string | null;
} {
  const maxResults = opts?.maxResults ?? 8;
  const excludeHost = opts?.excludeHost?.replace(/^www\./i, "").toLowerCase().trim() ?? "";

  const root = asRecord(serpDumpJson);
  const tasks = Array.isArray(root?.tasks) ? root.tasks : [];
  const task0 = asRecord(tasks[0]);
  const results = Array.isArray(task0?.result) ? task0.result : [];
  const result0 = asRecord(results[0]);
  const rawItems = Array.isArray(result0?.items) ? result0.items : [];

  const items: DfsGoogleOrganicItem[] = [];
  const paa: DfsGooglePaaItem[] = [];
  let featuredSnippet: string | null = null;
  const seenUrls = new Set<string>();

  for (const raw of rawItems) {
    const rec = asRecord(raw);
    if (!rec) continue;
    const type = typeof rec.type === "string" ? rec.type.toLowerCase() : "";

    if (type === "featured_snippet" || type === "ai_overview") {
      const desc =
        (typeof rec.description === "string" && rec.description.trim()) ||
        (typeof rec.text === "string" && rec.text.trim()) ||
        "";
      if (desc && !featuredSnippet) {
        featuredSnippet = desc.slice(0, 600);
      }
      continue;
    }

    if (type === "people_also_ask") {
      const subItems = Array.isArray(rec.items) ? rec.items : [];
      for (const sub of subItems) {
        const s = asRecord(sub);
        if (!s) continue;
        const q = typeof s.title === "string" ? s.title.trim() : "";
        if (!q) continue;
        const expanded = Array.isArray(s.expanded_element) ? asRecord(s.expanded_element[0]) : null;
        const answer =
          (typeof expanded?.description === "string" && expanded.description.trim()) ||
          (typeof s.description === "string" && s.description.trim()) ||
          "";
        const rawUrl =
          (typeof expanded?.url === "string" && expanded.url.trim()) ||
          (typeof s.url === "string" && s.url.trim()) ||
          "";
        const breadcrumb =
          (typeof expanded?.breadcrumb === "string" && expanded.breadcrumb.trim()) ||
          (typeof s.breadcrumb === "string" && s.breadcrumb.trim()) ||
          "";
        const domain =
          (typeof expanded?.domain === "string" && expanded.domain.trim()) ||
          (typeof s.domain === "string" && s.domain.trim()) ||
          "";
        const websiteName =
          (typeof expanded?.website_name === "string" && expanded.website_name.trim()) ||
          (typeof s.website_name === "string" && s.website_name.trim()) ||
          "";
        const resolved = resolveCitationUrlFromSerpFields({
          url: rawUrl,
          breadcrumb,
          domain,
          websiteName,
        });
        const url =
          resolved && !isUnusableGoogleCitationUrl(resolved) ? resolved : undefined;
        if (paa.length < 5) {
          paa.push({ question: q, answer: answer.slice(0, 320), url });
        }
      }
      continue;
    }

    if (type === "organic") {
      const rawUrl = typeof rec.url === "string" ? rec.url.trim() : "";
      const breadcrumb = typeof rec.breadcrumb === "string" ? rec.breadcrumb.trim() : "";
      const domainField = typeof rec.domain === "string" ? rec.domain.trim() : "";
      const websiteName =
        typeof rec.website_name === "string" ? rec.website_name.trim() : "";
      const url = resolveCitationUrlFromSerpFields({
        url: rawUrl,
        breadcrumb,
        domain: domainField,
        websiteName,
      });
      // Never feed google.com/goto (or bare Google) as citation evidence.
      if (!url || isUnusableGoogleCitationUrl(url)) continue;
      const host = normalizeHost(url);
      if (excludeHost && host === excludeHost) continue;
      const normUrl = url.replace(/\/+$/, "").toLowerCase();
      if (seenUrls.has(normUrl)) continue;
      seenUrls.add(normUrl);

      const title = typeof rec.title === "string" ? rec.title.trim() : "";
      const description = typeof rec.description === "string" ? rec.description.trim() : "";
      const rank =
        typeof rec.rank_group === "number"
          ? rec.rank_group
          : typeof rec.rank_absolute === "number"
            ? rec.rank_absolute
            : items.length + 1;

      items.push({
        rank,
        title: title || host || url,
        url,
        domain: host,
        description: description.slice(0, 360),
      });
      if (items.length >= maxResults) break;
    }
  }

  return { items, paa, featuredSnippet };
}

export function formatDfsGoogleSearchEvidenceBlock(
  query: string,
  extracted: {
    items: DfsGoogleOrganicItem[];
    paa: DfsGooglePaaItem[];
    featuredSnippet: string | null;
  },
): string {
  const lines: string[] = [`QUERY: ${query}`];
  if (extracted.featuredSnippet) {
    lines.push(`FEATURED_SNIPPET: ${extracted.featuredSnippet}`);
  }
  if (extracted.items.length > 0) {
    lines.push("ORGANIC_RESULTS:");
    for (const item of extracted.items) {
      const snippet = item.description ? ` — ${item.description}` : "";
      lines.push(`- [${item.rank}] ${item.title} (${item.url})${snippet}`);
    }
  }
  if (extracted.paa.length > 0) {
    lines.push("PEOPLE_ALSO_ASK:");
    for (const p of extracted.paa) {
      const ans = p.answer ? ` Answer: ${p.answer}` : "";
      const src = p.url ? ` (${p.url})` : "";
      lines.push(`- Q: ${p.question}${ans}${src}`);
    }
  }
  return lines.join("\n");
}

/**
 * Run a DataForSEO Google Organic SERP lookup and return structured snippets + URLs for LLM grounding.
 */
export async function fetchDfsGoogleSearchSnippets(input: {
  query: string;
  site?: WordPressSite | null;
  location?: string;
  maxResults?: number;
  excludeHost?: string;
}): Promise<DfsGoogleSearchEvidenceResult> {
  const query = input.query.trim();
  if (!query) {
    return { query: "", items: [], paa: [], featuredSnippet: null, urls: [], formattedBlock: "" };
  }
  try {
    const { serpDumpJson } = await fetchSerpOrganicForQuery({
      keyword: query,
      site: input.site,
      location: input.location,
    });
    const extracted = extractDfsGoogleSearchItems(serpDumpJson, {
      maxResults: input.maxResults ?? 8,
      excludeHost: input.excludeHost,
    });
    const urls = [
      ...extracted.items.map((i) => i.url),
      ...extracted.paa.map((p) => p.url).filter((u): u is string => Boolean(u)),
    ];
    const formattedBlock =
      extracted.items.length > 0 || extracted.paa.length > 0 || extracted.featuredSnippet
        ? formatDfsGoogleSearchEvidenceBlock(query, extracted)
        : "";
    return {
      query,
      items: extracted.items,
      paa: extracted.paa,
      featuredSnippet: extracted.featuredSnippet,
      urls: [...new Set(urls)],
      formattedBlock,
    };
  } catch {
    return { query, items: [], paa: [], featuredSnippet: null, urls: [], formattedBlock: "" };
  }
}

const STOP_WORDS = new Set([
  "the", "a", "an", "and", "or", "for", "of", "to", "in", "on", "with", "that", "this",
  "are", "is", "be", "can", "will", "your", "our", "you", "we", "their", "from", "into",
  "when", "where", "how", "what", "which", "about", "more", "most", "also", "very", "just",
]);

/**
 * Derive up to `maxQueries` concise Google search queries from extracted fact-check claims.
 * When `latestYear` is set, appends that year to every query (prefer current primary sources).
 */
export function buildFactCheckQueriesFromClaims(
  quotes: string[],
  opts?: { keyword?: string; city?: string; maxQueries?: number; latestYear?: number },
): string[] {
  const maxQueries = opts?.maxQueries ?? 4;
  const keyword = opts?.keyword?.trim() ?? "";
  const city = opts?.city?.trim() ?? "";
  const year =
    typeof opts?.latestYear === "number" && Number.isFinite(opts.latestYear) && opts.latestYear > 0
      ? String(Math.trunc(opts.latestYear))
      : "";
  const seen = new Set<string>();
  const queries: string[] = [];

  const withYear = (q: string): string => {
    if (!year) return q;
    if (new RegExp(`\\b${year}\\b`).test(q)) return q;
    return `${q} ${year}`.trim();
  };

  for (const raw of quotes) {
    const cleaned = raw
      .replace(/<[^>]+>/g, " ")
      .replace(/[^a-zA-Z0-9\s.'%-]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!cleaned) continue;
    const tokens = cleaned
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !STOP_WORDS.has(w.toLowerCase()));
    const core = tokens.slice(0, 9).join(" ").trim();
    if (!core) continue;
    const query = withYear(core.length < 24 && keyword ? `${core} ${keyword}`.trim() : core);
    const norm = query.toLowerCase();
    if (seen.has(norm)) continue;
    seen.add(norm);
    queries.push(query);
    if (queries.length >= maxQueries) break;
  }

  if (queries.length === 0 && keyword) {
    queries.push(withYear(city ? `${keyword} ${city}` : keyword));
  }
  return queries;
}

/**
 * Run DataForSEO Google Organic SERP for many queries in parallel and join evidence blocks.
 */
export async function fetchDfsGoogleSearchEvidenceForQueries(input: {
  queries: string[];
  site?: WordPressSite | null;
  location?: string;
  maxResults?: number;
  excludeHost?: string;
}): Promise<{
  results: DfsGoogleSearchEvidenceResult[];
  urls: string[];
  formattedBlock: string;
}> {
  const queries = [...new Set(input.queries.map((q) => q.trim()).filter(Boolean))];
  if (queries.length === 0) {
    return { results: [], urls: [], formattedBlock: "" };
  }
  const results = await Promise.all(
    queries.map((query) =>
      fetchDfsGoogleSearchSnippets({
        query,
        site: input.site,
        location: input.location,
        maxResults: input.maxResults,
        excludeHost: input.excludeHost,
      }),
    ),
  );
  const urls = [...new Set(results.flatMap((r) => r.urls))];
  const blocks = results.map((r) => r.formattedBlock).filter(Boolean);
  const formattedBlock =
    blocks.length > 0
      ? ["DATAFORSEO GOOGLE SEARCH EVIDENCE:", ...blocks].join("\n\n")
      : "";
  return { results, urls, formattedBlock };
}
