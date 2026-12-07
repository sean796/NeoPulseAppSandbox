import { z } from "zod";
import { parseModelJson } from "@/lib/model-json";
import { postOpenRouterAppChat } from "@/lib/openrouter-app-api";
import { getMetaModel } from "@/lib/optimization-settings-storage";
import { deletionBreaksSentence } from "@/lib/content-generation/table-cell-fill";

const EditSchema = z.object({
  quote: z.string().min(20),
  replacement: z.string(),
});

const ModelSchema = z.object({
  edits: z.array(EditSchema).max(12),
});

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["edits"],
  properties: {
    edits: {
      type: "array",
      maxItems: 12,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["quote", "replacement"],
        properties: {
          quote: { type: "string" },
          replacement: { type: "string" },
        },
      },
    },
  },
} as const;

function sectionPackets(html: string): string {
  const parts = html.split(/(?=<h2\b)/i).map((part) => part.trim()).filter(Boolean);
  return parts
    .slice(0, 12)
    .map((part, index) => `SECTION ${index + 1}:\n${part.slice(0, 2800)}`)
    .join("\n\n");
}

/** Replace exact repeated passages. A quote that appears twice is changed only at the later copy. */
export function applyOriginalityEdits(
  html: string,
  edits: Array<{ quote: string; replacement: string }>,
): string {
  let out = html;
  for (const edit of edits) {
    const quote = edit.quote.trim();
    if (quote.length < 20) continue;
    const first = out.indexOf(quote);
    if (first < 0) continue;
    const second = out.indexOf(quote, first + quote.length);
    const at = second >= 0 ? second : first;
    const replacement = edit.replacement.trim();
    if (!replacement && deletionBreaksSentence(out, quote)) {
      continue;
    }
    out = `${out.slice(0, at)}${replacement}${out.slice(at + quote.length)}`;
  }
  return out;
}

/**
 * One pass on the finished article. Later sections that restate an earlier
 * explanation are replaced. The first explanation of each point stays.
 */
export async function editRepeatedPassages(input: {
  html: string;
  apiKey: string;
  siteId?: string | null;
  signal?: AbortSignal;
}): Promise<string> {
  const html = input.html.trim();
  if (!html || !/<h2\b/i.test(html)) return input.html;

  const { content } = await postOpenRouterAppChat({
    apiKey: input.apiKey,
    model: getMetaModel(input.siteId),
    system: [
      "You eliminate repeated explanations and paraphrased thematic repetition from a finished article. Do not rewrite the whole article.",
      "The first section that fully explains a point (such as brand/tier positioning, a product-category list, or a showroom/consultation pitch) stays. In later sections where that same point is repeated or paraphrased across consecutive headings, delete the redundant full sentence or replace it with one tight sentence adding new section-specific value.",
      "quote MUST be an exact contiguous full sentence (or full <p>...</p>) in a LATER section, at least 20 characters. Never delete a partial clause that leaves a broken sentence.",
      "replacement is \"\" to delete that complete redundant sentence, or one short sentence that does not re-explain the earlier point.",
      "Keep diagnostic tables, one product comparison, and one illustrative example. Remove a second example that repeats the first.",
      "Return at most 12 edits. Return {\"edits\":[]} when nothing is repeated.",
    ].join(" "),
    user: sectionPackets(html),
    maxTokens: 4096,
    temperature: 0.2,
    reasoning: { effort: "minimal", exclude: true },
    signal: input.signal,
    responseFormat: {
      type: "json_schema",
      json_schema: { name: "originality_passage_edits", strict: false, schema: SCHEMA },
    },
  });

  const parsed = parseModelJson(content, ModelSchema, "originality passage edits");
  const edits = (parsed.edits ?? []).filter(
    (e): e is { quote: string; replacement: string } =>
      typeof e.quote === "string" && typeof e.replacement === "string",
  );
  return applyOriginalityEdits(html, edits);
}
