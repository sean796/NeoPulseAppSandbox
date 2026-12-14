import type { CSVRow } from "@/lib/bulk/bulk-csv-parser";
import { openRouterWebAppHeaders } from "@/lib/openrouter-attribution";
import { postOpenRouterAppChatFetch } from "@/lib/openrouter-app-api";
import {
  appendMasterInstructionsToSystemPrompt,
  buildSapMasterRulesWorkflowPrefix,
  ensureMasterInstructionsInMemory,
} from "@/lib/master-instructions-storage";
import { getCompetitorReportMaxOutputTokens } from "@/lib/competitor-research/competitor-report-openrouter-limits";

const META_FILL_CHUNK = 10;

export const SAP_META_AGENT_SYSTEM = `You are a **local SEO meta description agent** for service-area (SAP) landing pages.

Output **only** valid JSON: {"metas":["..."]} with **exactly one** meta description per input row in \`rows[]\`, same order.

Each input row has:
- \`title\` — the page headline. Use it as context. Do **not** copy it verbatim.
- \`keyword\` — a search-intent label for the service and place. It is context only. **Never copy or paste this string into the meta.**
- \`entity\` — the place the page serves. Write every place name in normal capitalization.

**Meta rules (mandatory):**
- **130-150 characters** per meta (count spaces; stay in range).
- Write one complete English sentence about the service in that place. A person should be able to read it aloud.
- Read title, keyword, and entity as context. Infer the offer and the place. Write fresh wording.
- Capitalize place names. Add articles and prepositions. Reorder the topic words so the sentence is grammatical.
- **Forbidden:** copying, pasting, or quoting the keyword string, including lowercase query dumps.
- **Forbidden:** opening with a stuffed query such as "Need {keyword}?" or "Looking for {keyword}?".
- **Forbidden:** duplicating the title string, pipe suffixes, brand/site name, em dash.
- Vary phrasing across rows in the batch.`;

export const BLOG_META_AGENT_SYSTEM = `You are an SEO meta description agent for national blog posts.

Output **only** valid JSON: {"metas":["..."]} with **exactly one** meta description per input row in \`rows[]\`, same order.

Each input row has \`title\` and \`keyword\`. \`entity\` may be empty.

**Meta rules (mandatory):**
- 145-160 characters (count spaces; stay in range).
- Write one elegant, fluent SERP sentence in complete English. Hook with a benefit or clear value, not a label.
- Use \`keyword\` and \`title\` as context only. Infer the topic. Write fresh wording.
- **Forbidden:** copying, pasting, or quoting the keyword string.
- **Forbidden:** opening with a stuffed query such as "Need {keyword}?" or "Looking for {keyword}?".
- **Forbidden:** starting with the keyword, starting with the title, "Keyword. …" or "Title. …" patterns, copying the title verbatim.
- Educational or commercial blog framing. No city, state, or country names unless the page is about that place.
- Never mention Bali or Bali blinds.
- Forbidden: pipe suffixes, site name, em dash.
- Vary phrasing across rows.`;

type MetaAgentResponse = {
  metas?: unknown;
};

function metasFromOpenRouterContent(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as MetaAgentResponse;
    if (!Array.isArray(parsed.metas)) return [];
    return parsed.metas.map((m) => String(m ?? "").trim());
  } catch {
    return [];
  }
}

function buildMetaFillPayload(rows: CSVRow[]): { title: string; keyword: string; entity: string }[] {
  return rows.map((row) => ({
    title: (row.title ?? "").trim(),
    keyword: (row.keyword ?? "").trim(),
    entity: (row.entity ?? "").trim(),
  }));
}

async function fetchMetasBatch(
  apiKey: string,
  model: string,
  siteId: string | undefined,
  rows: CSVRow[],
  systemPrompt: string,
): Promise<string[]> {
  if (rows.length === 0) return [];
  await ensureMasterInstructionsInMemory(siteId);
  const payload = buildMetaFillPayload(rows);
  const systemForModel = appendMasterInstructionsToSystemPrompt(
    `${buildSapMasterRulesWorkflowPrefix(siteId ?? null)}${systemPrompt}`,
    siteId ?? null,
  );

  const response = await postOpenRouterAppChatFetch( {
    method: "POST",
    headers: openRouterWebAppHeaders(apiKey),
    body: JSON.stringify({
      model,
      messages: [
        { role: "system", content: systemForModel },
        { role: "user", content: JSON.stringify({ rows: payload }) },
      ],
      temperature: 0.35,
      max_tokens: getCompetitorReportMaxOutputTokens(model),
      response_format: { type: "json_object" },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(
      `Meta description agent failed (${response.status})${errText ? `: ${errText.slice(0, 200)}` : ""}`,
    );
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const raw = data.choices?.[0]?.message?.content ?? "";
  const metas = metasFromOpenRouterContent(raw);
  if (metas.length >= rows.length) return metas.slice(0, rows.length);
  return [...metas, ...Array.from({ length: rows.length - metas.length }, () => "")];
}

function applyMetasAtIndices(out: CSVRow[], indices: number[], metas: string[]): void {
  for (let i = 0; i < indices.length; i++) {
    const idx = indices[i]!;
    if (idx < 0 || idx >= out.length) continue;
    out[idx] = { ...out[idx]!, meta_description: metas[i] ?? "" };
  }
}

export type FillSapRowMetaOptions = {
  apiKey: string;
  model: string;
  siteId?: string;
  siteName: string;
  /** When true, agent HTTP/parse failures throw (Prompt Ideas). */
  strict?: boolean;
  onProgress?: (done: number, total: number) => void;
  onRowsUpdate?: (rows: CSVRow[]) => void;
};

/** OpenRouter meta descriptions for SAP rows (after titles exist). */
export async function fillSapRowMetaFromOpenRouter(
  rows: CSVRow[],
  options: FillSapRowMetaOptions,
): Promise<CSVRow[]> {
  if (rows.length === 0) return rows;
  const apiKey = options.apiKey.trim();
  const model = options.model.trim();
  const siteId = options.siteId;
  const out = rows.map((r) => ({ ...r }));
  const total = out.length;

  const pendingIndices = out
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => !(row.meta_description ?? "").trim())
    .map(({ index }) => index);

  if (pendingIndices.length === 0) {
    options.onProgress?.(total, total);
    return out;
  }

  const chunkStarts: number[] = [];
  for (let chunkStart = 0; chunkStart < pendingIndices.length; chunkStart += META_FILL_CHUNK) {
    chunkStarts.push(chunkStart);
  }

  await Promise.all(
    chunkStarts.map(async (chunkStart) => {
      const chunkIndices = pendingIndices.slice(chunkStart, chunkStart + META_FILL_CHUNK);
      const chunkRows = chunkIndices.map((i) => out[i]!);
      try {
        const metas = await fetchMetasBatch(apiKey, model, siteId, chunkRows, SAP_META_AGENT_SYSTEM);
        applyMetasAtIndices(out, chunkIndices, metas);
      } catch {
        // Keep static rows; skip failed chunk
      }
      options.onRowsUpdate?.(out.map((row) => ({ ...row })));
      options.onProgress?.(
        out.filter((r) => (r.meta_description ?? "").trim().length > 0).length,
        total,
      );
    }),
  );

  return out;
}

/** OpenRouter meta descriptions for blog CSV rows (no entity required). */
export async function fillBlogRowMetaFromOpenRouter(
  rows: CSVRow[],
  options: FillSapRowMetaOptions,
): Promise<CSVRow[]> {
  if (rows.length === 0) return rows;
  const apiKey = options.apiKey.trim();
  const model = options.model.trim();
  const siteId = options.siteId;
  const out = rows.map((r) => ({ ...r }));
  const total = out.length;

  const pendingIndices = out
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => !(row.meta_description ?? "").trim())
    .map(({ index }) => index);

  if (pendingIndices.length === 0) {
    options.onProgress?.(total, total);
    return out;
  }

  const chunkStarts: number[] = [];
  for (let chunkStart = 0; chunkStart < pendingIndices.length; chunkStart += META_FILL_CHUNK) {
    chunkStarts.push(chunkStart);
  }

  await Promise.all(
    chunkStarts.map(async (chunkStart) => {
      const chunkIndices = pendingIndices.slice(chunkStart, chunkStart + META_FILL_CHUNK);
      const chunkRows = chunkIndices.map((i) => out[i]!);
      try {
        const metas = await fetchMetasBatch(apiKey, model, siteId, chunkRows, BLOG_META_AGENT_SYSTEM);
        applyMetasAtIndices(out, chunkIndices, metas);
      } catch (err) {
        if (options.strict) {
          throw err instanceof Error ? err : new Error(String(err));
        }
      }
      options.onRowsUpdate?.(out.map((row) => ({ ...row })));
      options.onProgress?.(
        out.filter((r) => (r.meta_description ?? "").trim().length > 0).length,
        total,
      );
    }),
  );

  return out;
}
