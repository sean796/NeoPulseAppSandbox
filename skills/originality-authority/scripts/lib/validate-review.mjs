/**
 * Validate an originality audit: passage plus paste-ready replacement.
 *
 * @param {unknown} reviewDoc
 * @returns {{ ok: true, audit: object } | { ok: false, errors: string[] }}
 */
export function validateReviewDoc(reviewDoc) {
  const errors = [];
  if (!reviewDoc || typeof reviewDoc !== "object" || Array.isArray(reviewDoc)) {
    return { ok: false, errors: ["review document must be an object"] };
  }
  const doc = /** @type {Record<string, unknown>} */ (reviewDoc);
  if (!Array.isArray(doc.findings)) {
    errors.push("findings must be an array");
  } else {
    doc.findings.forEach((row, index) => {
      const prefix = `findings[${index}]`;
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        errors.push(`${prefix} must be an object`);
        return;
      }
      const item = /** @type {Record<string, unknown>} */ (row);
      for (const key of ["quote", "replacement"]) {
        if (typeof item[key] !== "string" || item[key].trim() === "") {
          errors.push(`${prefix}.${key} must be a non-empty string`);
        }
      }
    });
  }
  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, audit: doc };
}
