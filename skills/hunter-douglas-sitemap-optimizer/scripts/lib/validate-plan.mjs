/** Validate and apply one page plan (mirrors the hub worker contract). */

const LISTS = [
  ["photoPlacements", "photoId", "photoIds", "photo"],
  ["videoPlacements", "videoId", "videoIds", "video"],
];

/**
 * @param {unknown} plan
 * @param {{ region: "CA"|"US", photoIds: Set<string>, videoIds: Set<string> }} ctx
 */
export function validatePlan(plan, ctx) {
  const errors = [];
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) {
    return { ok: false, errors: ["plan must be an object"] };
  }
  if (!Array.isArray(plan.edits)) errors.push("edits must be an array");
  for (const [list] of LISTS) {
    if (!Array.isArray(plan[list])) errors.push(`${list} must be an array`);
  }
  if (Array.isArray(plan.pdfLinks) ? plan.pdfLinks.length > 0 : plan.pdfLinks !== undefined) {
    errors.push("pdfLinks are forbidden; never upload or link Hunter Douglas PDFs");
  }
  if (typeof plan.summary !== "string") errors.push("summary must be a string");
  if (errors.length) return { ok: false, errors };

  plan.edits.forEach((edit, i) => {
    const replace = String(edit?.replace ?? "").toLowerCase();
    if (
      replace.includes(".pdf") ||
      replace.includes("product_specifications_guide") ||
      replace.includes("product specifications guide")
    ) {
      errors.push(`edits[${i}].replace must not link or reference Hunter Douglas PDFs or Product Specifications Guides`);
    }
  });

  for (const [list, key, ids, noun] of LISTS) {
    plan[list].forEach((item, i) => {
      const id = item?.[key];
      if (typeof id !== "string" || !ctx[ids].has(id)) {
        errors.push(`${list}[${i}].${key} is not in the ${noun} index`);
      } else if (!id.startsWith(ctx.region)) {
        errors.push(`${list}[${i}].${key} ${id} is not a ${ctx.region} ${noun}`);
      }
    });
  }

  return errors.length ? { ok: false, errors } : { ok: true, errors: [] };
}

/** Apply edits; a find not present in the HTML changes nothing. */
export function applyPlanEdits(html, edits) {
  return edits.reduce((out, edit) => out.replace(edit.find, () => edit.replace), html);
}
