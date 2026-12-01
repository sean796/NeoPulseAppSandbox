/** Drop model scratch notes and prompt/reasoning leakage that were emitted as article prose. */

/** Markdown bold that is not a list label (`**Label**:`). */
const PROCESS_LABEL = /\*\*[^*]{2,120}\*\*(?!\s*:)/g;

/** Markers inside a single <p>...</p> that identify leaked LLM prompt/reasoning/guardrail notes. */
const LEAKED_PARAGRAPH_INNER =
  /My immediate (?:goal|task|focus|aim|objective|priority)\b|The (?:emphasis|main goal|core task|primary goal|aim|objective) (?:is (?:on|to)|involves)\b|This (?:involves (?:identifying|creating|constructing|integrating|ensuring|writing|placing)|is a crucial step)\b|strictly adheres to the HTML-only format|HTML-only format|directly address(?:es)? the user(?:'|’|&#8217;)s (?:prompt|query)|adhering to (?:all )?specified SEO guidelines|contextual link from the sitemap|(?:two-to-three|2-3|three)-sentence HTML|2-3 concise sentences|without any extraneous elements|starting point for the response|informative for experts in the field|Product-specific statements and technical claims are evaluated against available supporting documentation|Where evidence requires qualification,\s*wording is adjusted/i;

function stripLeakedReasoningParagraphs(html: string): string {
  return html.replace(/<p\b[^>]*>[\s\S]*?<\/p>\s*/gi, (para) =>
    LEAKED_PARAGRAPH_INNER.test(para) ? "" : para,
  );
}

const DRAFT_SENTENCE =
  /(?:^|(?<=\s)|(?<=>))(?:I['’]m|I['’]ve|My (?:immediate\s+)?(?:aim|goal|focus|emphasis|current|task|objective)(?:\s+\w+)?|The (?:focus|emphasis|main goal|core task|aim|objective) (?:is (?:on|to)|involves)|This (?:involves (?:identifying|creating|constructing|integrating)|is a crucial step)|The following sections)[^<.!?\n]{0,500}(?:[.!?]|`)/gi;

const SCRATCH_MARKERS =
  /\*\*[^*]{2,120}\*\*(?!\s*:)|I['’]m\b|I['’]ve\b|My (?:immediate\s+)?(?:aim|goal|focus|emphasis|current|task|objective)\b|The (?:focus|emphasis|main goal|core task|aim|objective) (?:is (?:on|to)|involves)\b|The following sections\b|`+\s*section for an article|tag within the HTML document|This involves (?:creating|identifying|constructing|integrating)\b|This is a crucial step\b|HTML-only format|strictly adheres to the HTML|user(?:'|’|&#8217;)s (?:prompt|query)|specified SEO guidelines|contextual link from the sitemap|starting point for the response|informative for experts in the field|evaluated against available supporting documentation/i;

const SCRATCH_LINE =
  /^\s*(?:`+\s*)?(?:\*\*)?(?:Drafting|Focusing on|Refining Key|Crafting|Composing|Formulating)\b.*$/gim;

const FIRST_PERSON_DRAFT =
  /^\s*(?:I['’]m|My (?:immediate\s+)?(?:aim|goal|current|task|focus|objective)|The (?:emphasis|main goal|core task|aim|objective) (?:is|involves)|This (?:involves|is a crucial step))\b.*$/gim;

const BROKEN_LEAD_INLINE =
  /<\/h2>\s*`+\s*section for an article[\s\S]*?(?=\s*(?:<p\b|<h[23]\b|\*\*Drafting))/gi;

const BROKEN_LEAD_BLOCK =
  /(?:^|\n)\s*`+\s*section for an article[\s\S]*?(?=\n\s*(?:<p\b|\*\*|I['’]m |<h[23]\b)|$)/gi;

/** Model leaked a backtick and then talked about the HTML tag instead of writing the article. */
const BACKTICK_FRAGMENT =
  /(?:^|\n|>)\s*`+[^<\n]{0,500}|(?:^|\n)\s*(?:This involves creating the|tag within the HTML document|This foundational piece)[^<\n]*/gi;

/** A sentence left after a closed table, plus a stray closing tag. */
const BROKEN_AFTER_TABLE = /<\/table>\s*[^<]{1,300}<\/p>/gi;

/** A quoted line that is a note about the article, not a sentence inside a tag. */
const STRAY_QUOTE_LINE = /(?:^|\n)\s*"\s*[^<\n"]{0,400}/g;

export function stripModelScratchpad(text: string): string {
  let out = text ?? "";
  for (let i = 0; i < 8; i += 1) {
    const next = stripLeakedReasoningParagraphs(out)
      .replace(BROKEN_LEAD_INLINE, "</h2>\n")
      .replace(BROKEN_LEAD_BLOCK, "\n")
      .replace(BACKTICK_FRAGMENT, "\n")
      .replace(BROKEN_AFTER_TABLE, "</table>")
      .replace(STRAY_QUOTE_LINE, "\n")
      .replace(PROCESS_LABEL, "")
      .replace(DRAFT_SENTENCE, "")
      .replace(SCRATCH_LINE, "")
      .replace(FIRST_PERSON_DRAFT, "");
    if (next === out) break;
    out = next;
  }
  out = out
    .replace(/<p\b[^>]*>\s*`*\s*<\/p>/gi, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return out;
}

/** True when draft notes or prompt/reasoning leaks remain after stripping (or before). */
export function containsModelScratchpad(text: string): boolean {
  return SCRATCH_MARKERS.test(text ?? "");
}
