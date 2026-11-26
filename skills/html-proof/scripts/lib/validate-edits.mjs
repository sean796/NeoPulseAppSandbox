/**
 * Validate html-proof page-edits JSON.
 *
 * @param {unknown} doc
 * @returns {{ ok: true, edits: object } | { ok: false, errors: string[] }}
 */
export function validateEditsDoc(doc) {
  const errors = [];
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
    return { ok: false, errors: ["edits document must be an object"] };
  }
  const pageId = Number(doc.pageId);
  if (!Number.isInteger(pageId) || pageId < 1) {
    errors.push("pageId must be a positive integer");
  }

  const hasEdits = Array.isArray(doc.edits);
  const hasLegacy =
    Array.isArray(doc.gapEdits) || Array.isArray(doc.sectionRewrites) || Array.isArray(doc.tableFills);

  if (!hasEdits && !hasLegacy) {
    errors.push("edits must be an array (or legacy gapEdits/sectionRewrites)");
  }

  if (hasEdits) {
    doc.edits.forEach((row, i) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        errors.push(`edits[${i}] must be an object`);
        return;
      }
      if (typeof row.quote !== "string" || row.quote.trim() === "") {
        errors.push(`edits[${i}].quote must be a non-empty string`);
      }
      if (typeof row.replacement !== "string" || row.replacement.trim() === "") {
        errors.push(`edits[${i}].replacement must be a non-empty string`);
      } else if (blankDescriptionReplacement(row)) {
        errors.push(`edits[${i}].replacement must fill the empty description cell`);
      }
    });
  }

  if (Array.isArray(doc.gapEdits)) {
    doc.gapEdits.forEach((row, i) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        errors.push(`gapEdits[${i}] must be an object`);
        return;
      }
      if (typeof row.quote !== "string" || row.quote.trim() === "") {
        errors.push(`gapEdits[${i}].quote must be a non-empty string`);
      }
      if (typeof row.replacement !== "string" || row.replacement.trim() === "") {
        errors.push(`gapEdits[${i}].replacement must be a non-empty string`);
      }
    });
  }

  if (Array.isArray(doc.tableFills)) {
    doc.tableFills.forEach((row, i) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        errors.push(`tableFills[${i}] must be an object`);
        return;
      }
      if (typeof row.quote !== "string" || row.quote.trim() === "") {
        errors.push(`tableFills[${i}].quote must be a non-empty string`);
      }
      if (typeof row.replacement !== "string" || row.replacement.trim() === "") {
        errors.push(`tableFills[${i}].replacement must be a non-empty string`);
      }
    });
  }

  if (Array.isArray(doc.sectionRewrites)) {
    doc.sectionRewrites.forEach((row, i) => {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        errors.push(`sectionRewrites[${i}] must be an object`);
        return;
      }
      if (typeof row.earlierHeading !== "string" || row.earlierHeading.trim() === "") {
        errors.push(`sectionRewrites[${i}].earlierHeading must be a non-empty string`);
      }
      if (typeof row.laterHeading !== "string" || row.laterHeading.trim() === "") {
        errors.push(`sectionRewrites[${i}].laterHeading must be a non-empty string`);
      }
      if (typeof row.replacementHtml !== "string" || row.replacementHtml.trim() === "") {
        errors.push(`sectionRewrites[${i}].replacementHtml must be a non-empty string`);
      }
      if (
        typeof row.replacementHtml === "string" &&
        typeof row.earlierHeading === "string" &&
        row.replacementHtml.includes(`data-html-proof-earlier="${row.earlierHeading}"`)
      ) {
        errors.push(`sectionRewrites[${i}] must not mark the earlier section`);
      }
    });
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return {
    ok: true,
    edits: {
      pageId,
      edits: hasEdits ? doc.edits : [],
      gapEdits: Array.isArray(doc.gapEdits) ? doc.gapEdits : [],
      tableFills: Array.isArray(doc.tableFills) ? doc.tableFills : [],
      sectionRewrites: Array.isArray(doc.sectionRewrites) ? doc.sectionRewrites : [],
    },
  };
}

function blankDescriptionReplacement(row) {
  const before = typeof row.before === "string" ? row.before : "";
  if (!before.startsWith("Empty description cell")) return false;
  const html = row.replacement;
  const cells = [...html.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)];
  if (cells.length >= 2) {
    const second = cells[1][1].replace(/<[^>]+>/g, "").replace(/&nbsp;|&#160;/gi, " ").trim();
    return second === "";
  }
  const visible = html.replace(/<[^>]+>/g, "").replace(/&nbsp;|&#160;/gi, " ").trim();
  return visible === "";
}

/**
 * @param {string} raw
 * @returns {{ ok: true, edits: object } | { ok: false, errors: string[] }}
 */
export function validateEditsJson(raw) {
  let doc;
  try {
    doc = JSON.parse(raw);
  } catch {
    return { ok: false, errors: ["edits JSON is invalid"] };
  }
  return validateEditsDoc(doc);
}

/**
 * True when the earlier section HTML still appears unchanged in the candidate page.
 *
 * @param {string} earlierHtml
 * @param {string} candidateHtml
 */
export function earlierSectionUntouched(earlierHtml, candidateHtml) {
  if (typeof earlierHtml !== "string" || earlierHtml === "") {
    return false;
  }
  if (typeof candidateHtml !== "string") {
    return false;
  }
  return candidateHtml.includes(earlierHtml);
}
