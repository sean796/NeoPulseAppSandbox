/** Validate a NAP contact link fix plan. */

const ISSUE_TYPES = new Set(["bare_phone", "bad_tel_href", "bare_email"]);

/**
 * @param {unknown} plan
 * @param {{ siteId?: string } | null} count
 */
export function validatePlan(plan, count = null) {
  const errors = [];
  if (!plan || typeof plan !== "object" || Array.isArray(plan)) {
    return { ok: false, errors: ["Plan must be an object"] };
  }
  const siteId = String(plan.siteId ?? "").trim();
  if (!siteId) errors.push("siteId is required");
  if (count && count.siteId && String(count.siteId) !== siteId) {
    errors.push("plan.siteId must match count.siteId");
  }
  if (!Array.isArray(plan.fixes)) {
    errors.push("fixes must be an array");
    return { ok: false, errors };
  }
  for (let i = 0; i < plan.fixes.length; i += 1) {
    const row = plan.fixes[i];
    const label = `fixes[${i}]`;
    if (!row || typeof row !== "object") {
      errors.push(`${label} must be an object`);
      continue;
    }
    const postId = Number(row.postId ?? 0);
    if (!Number.isInteger(postId) || postId < 1) {
      errors.push(`${label}.postId must be a positive integer`);
    }
    if (!String(row.url ?? "").trim()) {
      errors.push(`${label}.url is required`);
    }
    if (!Array.isArray(row.issues) || row.issues.length < 1) {
      errors.push(`${label}.issues must be a non-empty array`);
      continue;
    }
    for (let j = 0; j < row.issues.length; j += 1) {
      const issue = row.issues[j];
      const il = `${label}.issues[${j}]`;
      if (!issue || typeof issue !== "object") {
        errors.push(`${il} must be an object`);
        continue;
      }
      if (!ISSUE_TYPES.has(String(issue.type ?? ""))) {
        errors.push(`${il}.type must be bare_phone, bad_tel_href, or bare_email`);
      }
      if (!String(issue.found ?? "").trim()) errors.push(`${il}.found is required`);
      if (!String(issue.want ?? "").trim()) errors.push(`${il}.want is required`);
      const want = String(issue.want ?? "");
      if (issue.type === "bare_phone" || issue.type === "bad_tel_href") {
        if (!/^tel:\+1\d{10}$/.test(want)) {
          errors.push(`${il}.want must be E.164 tel:+1##########`);
        }
      }
      if (issue.type === "bare_email" && !/^mailto:.+@.+$/i.test(want)) {
        errors.push(`${il}.want must be a mailto: address`);
      }
    }
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, plan };
}
