/**
 * Pulse-only site archive normalize, SHA-256 hashing, and field diffs (zero ACF).
 */

import { createHash } from "node:crypto";

export const SCHEMA_VERSION = "1.0.0";

export const PULSE_SEO_KEYS = [
  "neo_pulse_seo_title",
  "neo_pulse_seo_description",
  "neo_pulse_seo_focus_keyword",
  "seo_title",
  "meta_description",
  "keyword_focus",
  "focus_keyword",
  "seo_research",
  "faq",
  "seo_faq",
  "date_modifier",
  "seo_date_modifier",
  "prompt_modifier",
  "seo_prompt_modifier",
  "origin",
  "page_url",
];

const CORE_KEYS = [
  "id",
  "postType",
  "status",
  "slug",
  "url",
  "title",
  "excerpt",
  "content",
  "authorId",
  "authorName",
  "dateGmt",
  "modifiedGmt",
  "parentId",
  "menuOrder",
  "featuredMediaId",
  "featuredMediaUrl",
  "categories",
  "tags",
];

/**
 * @param {unknown} value
 * @returns {string[]}
 */
function stringList(value) {
  if (!Array.isArray(value)) return [];
  return value.map((v) => String(v)).filter((s) => s !== "");
}

/**
 * Stable JSON for hashing (sorted object keys, no whitespace).
 * @param {unknown} value
 */
export function stableStringify(value) {
  return JSON.stringify(sortKeys(value));
}

/**
 * @param {unknown} value
 * @returns {unknown}
 */
function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const key of Object.keys(value).sort()) {
      out[key] = sortKeys(/** @type {Record<string, unknown>} */ (value)[key]);
    }
    return out;
  }
  return value;
}

/**
 * @param {unknown} value
 */
export function sha256Json(value) {
  return createHash("sha256").update(stableStringify(value), "utf8").digest("hex");
}

/**
 * Strip any ACF payload and normalize to archive item contract.
 * @param {Record<string, unknown>} raw
 */
export function normalizeItem(raw) {
  /** @type {Record<string, string>} */
  const pulse = {};
  /** @type {Record<string, unknown>} */
  let src = {};
  if (raw.pulseSeo && typeof raw.pulseSeo === "object") {
    src = /** @type {Record<string, unknown>} */ (raw.pulseSeo);
  } else if (raw.fields && typeof raw.fields === "object") {
    src = /** @type {Record<string, unknown>} */ (raw.fields);
  } else if (raw.meta && typeof raw.meta === "object") {
    src = /** @type {Record<string, unknown>} */ (raw.meta);
  }
  for (const key of PULSE_SEO_KEYS) {
    if (!(key in src)) continue;
    const val = src[key];
    if (val == null) continue;
    if (typeof val === "string" && val.trim() === "") continue;
    pulse[key] = typeof val === "string" || typeof val === "number" || typeof val === "boolean"
      ? String(val)
      : JSON.stringify(val);
  }

  const item = {
    id: Number(raw.id ?? 0) || 0,
    postType: String(raw.postType ?? raw.type ?? "post"),
    status: String(raw.status ?? ""),
    slug: String(raw.slug ?? ""),
    url: String(raw.url ?? raw.link ?? ""),
    title: String(raw.title ?? ""),
    excerpt: String(raw.excerpt ?? ""),
    content: String(raw.content ?? ""),
    authorId: Number(raw.authorId ?? raw.author ?? 0) || 0,
    authorName: String(raw.authorName ?? ""),
    dateGmt: String(raw.dateGmt ?? raw.date_gmt ?? ""),
    modifiedGmt: String(raw.modifiedGmt ?? raw.modified_gmt ?? ""),
    parentId: Number(raw.parentId ?? raw.parent ?? 0) || 0,
    menuOrder: Number(raw.menuOrder ?? raw.menu_order ?? 0) || 0,
    featuredMediaId: Number(raw.featuredMediaId ?? raw.featured_media ?? 0) || 0,
    featuredMediaUrl: String(raw.featuredMediaUrl ?? ""),
    categories: stringList(raw.categories),
    tags: stringList(raw.tags),
    pulseSeo: pulse,
  };

  const blobPayload = blobPayloadFromItem(item);
  const sha = sha256Json(blobPayload);
  return {
    ...item,
    blobSha256: sha,
    contentSha256: createHash("sha256").update(item.content, "utf8").digest("hex"),
    metaSha256: sha256Json(pulse),
  };
}

/**
 * @param {Record<string, unknown>} item
 */
export function blobPayloadFromItem(item) {
  return {
    sha256: "",
    title: String(item.title ?? ""),
    excerpt: String(item.excerpt ?? ""),
    content: String(item.content ?? ""),
    pulseSeo: item.pulseSeo && typeof item.pulseSeo === "object" ? item.pulseSeo : {},
    slug: String(item.slug ?? ""),
    url: String(item.url ?? ""),
    status: String(item.status ?? ""),
    categories: stringList(item.categories),
    tags: stringList(item.tags),
    featuredMediaUrl: String(item.featuredMediaUrl ?? ""),
  };
}

/**
 * @param {Record<string, unknown>} item
 */
export function blobDocument(item) {
  const payload = blobPayloadFromItem(item);
  payload.sha256 = String(item.blobSha256 ?? sha256Json(payload));
  return payload;
}

/**
 * @param {string} sha
 */
export function blobRelPath(sha) {
  const clean = String(sha || "").toLowerCase().replace(/[^a-f0-9]/g, "");
  const aa = clean.slice(0, 2).padEnd(2, "0");
  return `blobs/${aa}/${clean}.json`;
}

/**
 * @param {unknown} a
 * @param {unknown} b
 */
function valuesEqual(a, b) {
  return stableStringify(a) === stableStringify(b);
}

/**
 * @param {unknown} value
 */
function diffPreview(value) {
  if (value == null) return null;
  if (typeof value === "string") {
    return value.length > 200 ? `${value.slice(0, 197)}...` : value;
  }
  if (Array.isArray(value) || typeof value === "object") {
    const json = JSON.stringify(value);
    return json.length > 200 ? `${json.slice(0, 197)}...` : value;
  }
  return value;
}

/**
 * @param {Record<string, unknown>|null|undefined} before
 * @param {Record<string, unknown>|null|undefined} after
 */
export function diffItems(before, after) {
  if (!before && !after) {
    return { changedFields: [], fieldDiffs: {}, event: "unchanged" };
  }
  if (!before && after) {
    return { changedFields: ["created"], fieldDiffs: {}, event: "created" };
  }
  if (before && !after) {
    return { changedFields: ["deleted"], fieldDiffs: {}, event: "deleted" };
  }

  /** @type {string[]} */
  const changed = [];
  /** @type {Record<string, { before: unknown, after: unknown }>} */
  const diffs = {};

  for (const key of CORE_KEYS) {
    let b;
    let a;
    if (key === "content" || key === "excerpt" || key === "title") {
      b = String(before?.[key] ?? "");
      a = String(after?.[key] ?? "");
    } else if (key === "categories" || key === "tags") {
      b = stringList(before?.[key]);
      a = stringList(after?.[key]);
    } else {
      b = before?.[key] ?? null;
      a = after?.[key] ?? null;
    }
    if (valuesEqual(b, a)) continue;
    changed.push(key);
    diffs[key] = { before: diffPreview(b), after: diffPreview(a) };
  }

  const bp = /** @type {Record<string, unknown>} */ (before?.pulseSeo && typeof before.pulseSeo === "object" ? before.pulseSeo : {});
  const ap = /** @type {Record<string, unknown>} */ (after?.pulseSeo && typeof after.pulseSeo === "object" ? after.pulseSeo : {});
  const keys = [...new Set([...Object.keys(bp), ...Object.keys(ap)])].sort();
  for (const key of keys) {
    const b = bp[key] ?? null;
    const a = ap[key] ?? null;
    if (valuesEqual(b, a)) continue;
    const field = `pulseSeo.${key}`;
    changed.push(field);
    diffs[field] = { before: diffPreview(b), after: diffPreview(a) };
  }

  let event = "updated";
  if (changed.length === 0) event = "unchanged";
  else if (changed.length === 1 && changed[0] === "status") event = "status_changed";
  else if (changed.includes("url") || changed.includes("slug")) event = "url_changed";
  else if (changed.every((f) => f.startsWith("pulseSeo."))) event = "meta_changed";

  return { changedFields: changed, fieldDiffs: diffs, event };
}

/**
 * Turn WP native revision rows into blob + revision timeline entries.
 * @param {Record<string, unknown>} parentItem normalized current item
 * @param {Array<Record<string, unknown>>} revisions
 */
export function ingestWpRevisions(parentItem, revisions) {
  /** @type {Array<{ blob: Record<string, unknown>, revision: Record<string, unknown> }>} */
  const out = [];
  let prevSha = "";
  const sorted = [...revisions].sort((a, b) =>
    String(a.dateGmt || a.modifiedGmt || "").localeCompare(String(b.dateGmt || b.modifiedGmt || "")),
  );
  for (const rev of sorted) {
    const raw = {
      id: parentItem.id,
      postType: parentItem.postType,
      status: parentItem.status,
      slug: parentItem.slug,
      url: parentItem.url,
      title: rev.title ?? parentItem.title,
      excerpt: rev.excerpt ?? "",
      content: rev.content ?? "",
      authorId: rev.authorId ?? parentItem.authorId,
      authorName: parentItem.authorName,
      dateGmt: rev.dateGmt ?? "",
      modifiedGmt: rev.modifiedGmt ?? rev.dateGmt ?? "",
      parentId: parentItem.parentId,
      menuOrder: parentItem.menuOrder,
      featuredMediaId: parentItem.featuredMediaId,
      featuredMediaUrl: parentItem.featuredMediaUrl,
      categories: parentItem.categories,
      tags: parentItem.tags,
      pulseSeo: parentItem.pulseSeo,
    };
    const item = normalizeItem(/** @type {Record<string, unknown>} */ (raw));
    const blob = blobDocument(item);
    const revision = {
      timestamp: String(rev.dateGmt || rev.modifiedGmt || new Date().toISOString()),
      source: "wp_revision",
      actor: "wordpress",
      action: "revision",
      wpRevisionId: Number(rev.wpRevisionId ?? 0) || 0,
      blobSha256: item.blobSha256,
      prevBlobSha256: prevSha,
      changedFields: prevSha ? ["content", "title", "excerpt"] : ["created"],
    };
    out.push({ blob, revision });
    prevSha = item.blobSha256;
  }
  return out;
}

/**
 * Assert no ACF keys anywhere in an object tree.
 * @param {unknown} value
 * @param {string} [path]
 */
export function assertNoAcf(value, path = "$") {
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertNoAcf(v, `${path}[${i}]`));
    return;
  }
  if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      if (k === "acf" || k.toLowerCase() === "acf") {
        throw new Error(`ACF key forbidden at ${path}.${k}`);
      }
      assertNoAcf(v, `${path}.${k}`);
    }
  }
}
