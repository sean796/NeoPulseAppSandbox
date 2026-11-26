/**
 * Last-position contract for blog body, FAQ, and related writers.
 * Recency matters: append this after other length/scope rules.
 */
export const COMPLETE_SENTENCE_STOP_RULE = `**COMPLETE SENTENCES (mandatory, last rule):**
Every prose sentence, bullet item, full-sentence table cell, and FAQ answer must end with . ! or ?.
Short table headers (<th>) and 1-3 word label cells (e.g. "Price tier", "Feature", "Best for") must NOT have trailing periods.
If the length budget is tight, finish the current sentence and STOP.
Forbidden: ending on "because", "and", "which", a lone article/preposition ("starts with a."), a lone word, a mid-word cutoff, an empty or period-only table cell (<td>.</td>), or an unclosed HTML tag.`;
