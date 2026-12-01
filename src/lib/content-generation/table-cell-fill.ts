/** Count <td> cells whose visible text is blank or punctuation/symbol-only (e.g. `.` or `-`). */

const PUNCTUATION_ONLY_RE = /^[\s.,;:!?–—\-/|*•·]+$/;

/** Matches a sentence cut off on a dangling article, preposition, conjunction, or objectless transitive verb (e.g. "starts with a.", "Blind Magic recommends."). */
export const DANGLING_SENTENCE_END_RE =
  /\b(?:a|an|the|with|for|to|of|in|on|at|by|from|and|or|but|because|which|that|into|onto|about|around|between|through|without|during|including|such as|recommends|offers|provides|suggests|includes|requires|uses|installs|explains|notes|shows|finds|sees|chooses|carries|supplies|handles|covers|delivers|cause|causing)\s*[.!?]["']?\s*$/i;

/** Mid-sentence collision after a partial-clause delete (e.g. "here,.", "with, corroded", "and cause, so"). */
export const MID_SENTENCE_COLLISION_RE =
  /,\s*[.!?]|[.!?]\s*,|\b(?:and|or|with|for|to|of|in|on|at|by|from|cause|causing)\s*,\s+\w/i;

function plainFromHtml(raw: string): string {
  return String(raw ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function isCellTextBlankOrPunctuationOnly(rawCellInnerHtml: string): boolean {
  const text = plainFromHtml(rawCellInnerHtml);
  if (!text) return true;
  return PUNCTUATION_ONLY_RE.test(text);
}

export function emptyTableCellCount(html: string): number {
  const source = String(html ?? "");
  const re = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
  let count = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) !== null) {
    if (isCellTextBlankOrPunctuationOnly(match[1])) count += 1;
  }
  return count;
}

/** True when deleting quote would leave a table cell blank or punctuation-only (e.g. `<td>.</td>`). */
export function deletionEmptiesTableCell(html: string, quote: string): boolean {
  const needle = String(quote ?? "");
  if (!needle || !html.includes(needle)) return false;
  return emptyTableCellCount(html.split(needle).join("")) > emptyTableCellCount(html);
}

/**
 * True when `quote` is not a complete standalone sentence inside its host block
 * (must start at a sentence/block boundary and end with . ! or ?).
 */
export function quoteIsPartialSentenceClause(html: string, quote: string): boolean {
  const needle = String(quote ?? "").trim();
  if (!needle || !html.includes(needle)) return false;
  const plainNeedle = plainFromHtml(needle);
  if (!plainNeedle) return false;
  if (!/[.!?]"?$/.test(plainNeedle)) return true;

  const blockRe = /<(p|li|td|summary|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(html)) !== null) {
    const inner = m[2] ?? "";
    if (!inner.includes(needle) && !plainFromHtml(inner).includes(plainNeedle)) continue;
    const plain = plainFromHtml(inner);
    const at = plain.indexOf(plainNeedle);
    if (at < 0) continue;
    const before = plain.slice(0, at).trimEnd();
    if (before.length === 0) return false;
    if (/[.!?]"?$/.test(before)) return false;
    return true;
  }
  // Quote not found inside a tracked block: treat as unsafe partial unless it looks like a full sentence alone.
  return !/^[A-Z0-9“"'(]/.test(plainNeedle) || !/[.!?]"?$/.test(plainNeedle);
}

function countBrokenBlocks(src: string): number {
  const blockRe = /<(p|li|td|summary|blockquote)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let broken = 0;
  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(src)) !== null) {
    const tag = m[1]!.toLowerCase();
    const plain = plainFromHtml(m[2] ?? "");
    if (!plain) {
      if (tag === "td") broken += 1;
      continue;
    }
    if (
      PUNCTUATION_ONLY_RE.test(plain) ||
      DANGLING_SENTENCE_END_RE.test(plain) ||
      MID_SENTENCE_COLLISION_RE.test(plain) ||
      (plain.split(/\s+/).length >= 4 && /[,;:\-]\s*$/.test(plain))
    ) {
      broken += 1;
    }
  }
  return broken;
}

/** True when deleting `quote` leaves a broken/dangling sentence or orphan fragment in a `<p>`, `<li>`, or `<td>`. */
export function deletionBreaksSentence(html: string, quote: string): boolean {
  const needle = String(quote ?? "");
  if (!needle || !html.includes(needle)) return false;
  if (deletionEmptiesTableCell(html, needle)) return true;
  if (quoteIsPartialSentenceClause(html, needle)) return true;

  const after = html.split(needle).join("");
  return countBrokenBlocks(after) > countBrokenBlocks(html);
}
