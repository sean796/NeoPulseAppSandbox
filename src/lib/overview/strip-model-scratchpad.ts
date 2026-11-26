/** Drop model scratch notes that were published as article prose. */

/** Markdown bold that is not a list label (`**Label**:`). */
const PROCESS_LABEL = /\*\*[^*]{2,120}\*\*(?!\s*:)/g;

const DRAFT_SENTENCE =
  /(?:^|(?<=\s)|(?<=>))(?:I['’]m|I['’]ve|My (?:aim|goal|focus|emphasis|current)(?:\s+\w+)?|The focus is on|The following sections)[^<.!?\n]{0,500}[.!?]/gi;

const SCRATCH_MARKERS =
  /\*\*[^*]{2,120}\*\*(?!\s*:)|I['’]m\b|I['’]ve\b|My (?:aim|goal|focus|emphasis|current)\b|The focus is on\b|The following sections\b|`+\s*section for an article|tag within the HTML document|This involves creating the/i;

const SCRATCH_LINE =
  /^\s*(?:`+\s*)?(?:\*\*)?(?:Drafting|Focusing on|Refining Key|Crafting|Composing|Formulating)\b.*$/gim;

const FIRST_PERSON_DRAFT =
  /^\s*(?:I['’]m|My (?:aim|goal|current))\b.*$/gim;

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
    const next = out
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
    .replace(/<p>\s*<\/p>/gi, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return out;
}

/** True when draft notes remain after stripping (or before). */
export function containsModelScratchpad(text: string): boolean {
  return SCRATCH_MARKERS.test(text ?? "");
}
