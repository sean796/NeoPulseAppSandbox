/** Count <td> cells whose visible text is blank or punctuation/symbol-only (e.g. `.` or `-`). */

const PUNCTUATION_ONLY_RE = /^[\s.,;:!?–—\-/|*•·]+$/;

/** Matches a sentence cut off on a dangling article, preposition, conjunction, or objectless transitive verb (e.g. "starts with a.", "Blind Magic recommends."). */
export const DANGLING_SENTENCE_END_RE =
  /\b(?:a|an|the|with|for|to|of|in|on|at|by|from|and|or|but|because|which|that|into|onto|about|around|between|through|without|during|including|such as|recommends|offers|provides|suggests|includes|requires|uses|installs|explains|notes|shows|finds|sees|chooses|carries|supplies|handles|covers|delivers)\s*[.!?]["']?\s*$/i;

export function isCellTextBlankOrPunctuationOnly(rawCellInnerHtml: string): boolean {
  const text = String(rawCellInnerHtml ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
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

/** True when deleting `quote` leaves a broken/dangling sentence or orphan fragment in a `<p>`, `<li>`, or `<td>`. */
export function deletionBreaksSentence(html: string, quote: string): boolean {
  const needle = String(quote ?? "");
  if (!needle || !html.includes(needle)) return false;
  if (deletionEmptiesTableCell(html, needle)) return true;

  const after = html.split(needle).join("");
  const blockRe = /<(p|li|td)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  const countBroken = (src: string): number => {
    let broken = 0;
    let m: RegExpExecArray | null;
    while ((m = blockRe.exec(src)) !== null) {
      const tag = m[1]!.toLowerCase();
      const plain = m[2]
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;/gi, " ")
        .replace(/\s+/g, " ")
        .trim();
      if (!plain) {
        if (tag === "td") broken += 1;
        continue;
      }
      if (PUNCTUATION_ONLY_RE.test(plain) || DANGLING_SENTENCE_END_RE.test(plain)) {
        broken += 1;
      }
    }
    return broken;
  };
  return countBroken(after) > countBroken(html);
}
