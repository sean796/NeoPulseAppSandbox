/** Validate and apply one page plan (mirrors the hub worker contract). */

const LISTS = [
  ["photoPlacements", "photoId", "photoIds", "photo"],
  ["videoPlacements", "videoId", "videoIds", "video"],
  ["pdfLinks", "guideId", "guideIds", "spec guide"],
];

/**
 * @param {unknown} plan
 * @param {{ region: "CA"|"US", photoIds: Set<string>, videoIds: Set<string>, guideIds: Set<string> }} ctx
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
  if (typeof plan.summary !== "string") errors.push("summary must be a string");
  if (errors.length) return { ok: false, errors };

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
