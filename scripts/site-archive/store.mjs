/**
 * Read/merge/write Wayback archive files under clients/<slug>/archive/.
 */

import fs from "node:fs";
import path from "node:path";
import {
  SCHEMA_VERSION,
  assertNoAcf,
  blobDocument,
  blobRelPath,
  diffItems,
  ingestWpRevisions,
  normalizeItem,
} from "./diff-engine.mjs";

/**
 * @param {string} root
 * @param {string} slug
 */
export function archivePaths(root, slug) {
  const base = path.join(root, "clients", slug, "archive");
  return {
    base,
    manifest: path.join(base, "manifest.json"),
    index: path.join(base, "index.jsonl"),
    itemsDir: path.join(base, "items"),
    blobsDir: path.join(base, "blobs"),
    revisionsDir: path.join(base, "revisions"),
    changes: path.join(base, "changes.jsonl"),
    schema: path.join(root, "schemas", "site-archive-v1.schema.json"),
  };
}

/**
 * @param {string} filePath
 * @returns {Array<Record<string, unknown>>}
 */
export function loadJsonl(filePath) {
  if (!fs.existsSync(filePath)) return [];
  const lines = fs.readFileSync(filePath, "utf8").split(/\r?\n/).filter(Boolean);
  /** @type {Array<Record<string, unknown>>} */
  const out = [];
  for (const line of lines) {
    try {
      out.push(JSON.parse(line));
    } catch {
      // skip bad lines
    }
  }
  return out;
}

/**
 * @param {string} filePath
 * @param {Array<object>} rows
 */
export function appendJsonl(filePath, rows) {
  if (!rows.length) return;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const body = rows.map((r) => JSON.stringify(r)).join("\n") + "\n";
  fs.appendFileSync(filePath, body, "utf8");
}

/**
 * @param {string} filePath
 * @param {unknown} value
 */
export function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

/**
 * @param {string} filePath
 * @returns {Record<string, unknown>|null}
 */
export function readJson(filePath) {
  if (!fs.existsSync(filePath)) return null;
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

export function siteArchiveSchema() {
  return {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    $id: "https://neodigital.ca/schemas/site-archive-v1.schema.json",
    title: "Neo Pulse site archive v1",
    type: "object",
    description: "Wayback-style Pulse-only site backup (zero ACF).",
    properties: {
      schemaVersion: { type: "string" },
      manifest: {
        type: "object",
        required: ["schemaVersion", "siteId", "slug", "lastPulledAt", "lastPullStatus"],
      },
      indexRow: {
        type: "object",
        required: ["id", "postType", "blobSha256"],
      },
      item: {
        type: "object",
        required: ["id", "postType", "pulseSeo", "blobSha256"],
        additionalProperties: true,
        properties: {
          acf: false,
        },
      },
      blob: {
        type: "object",
        required: ["sha256", "title", "content", "pulseSeo"],
      },
      revisionEntry: {
        type: "object",
        required: ["timestamp", "source", "blobSha256"],
      },
      changeEntry: {
        type: "object",
        required: ["timestamp", "date", "postId", "event", "source"],
      },
    },
  };
}

/**
 * Merge a hub pull into the on-disk archive for one client.
 *
 * @param {{
 *   root: string,
 *   site: { siteId: string, slug: string, domain?: string, siteUrl?: string, name?: string },
 *   items: Array<Record<string, unknown>>,
 *   revisions?: Array<Record<string, unknown>>,
 *   pulledAt?: string,
 *   status?: "ok"|"error",
 *   error?: string|null,
 * }} opts
 */
export function mergeSitePull(opts) {
  const {
    root,
    site,
    items: rawItems,
    revisions = [],
    pulledAt = new Date().toISOString(),
    status = "ok",
    error = null,
  } = opts;
  const slug = site.slug;
  const paths = archivePaths(root, slug);
  fs.mkdirSync(paths.base, { recursive: true });
  fs.mkdirSync(paths.itemsDir, { recursive: true });
  fs.mkdirSync(paths.blobsDir, { recursive: true });
  fs.mkdirSync(paths.revisionsDir, { recursive: true });

  writeJson(paths.schema, siteArchiveSchema());

  if (status === "error") {
    const prevManifest = readJson(paths.manifest) || {};
    const manifest = {
      ...prevManifest,
      schemaVersion: SCHEMA_VERSION,
      siteId: site.siteId,
      slug,
      domain: site.domain || site.siteUrl || prevManifest.domain || "",
      name: site.name || prevManifest.name || "",
      lastPulledAt: pulledAt,
      lastPullStatus: "error",
      lastError: error,
      previousPulledAt: prevManifest.lastPulledAt || null,
    };
    writeJson(paths.manifest, manifest);
    return {
      slug,
      manifest,
      blobsWritten: 0,
      revisionsAppended: 0,
      changesThisRun: 0,
      totalItems: Number(prevManifest.totalItems || 0),
    };
  }

  /** @type {Map<string, Record<string, unknown>>} */
  const prevByKey = new Map();
  for (const row of loadJsonl(paths.index)) {
    const key = `${row.postType}-${row.id}`;
    prevByKey.set(key, row);
  }

  /** @type {Map<number, Array<Record<string, unknown>>>} */
  const revsByParent = new Map();
  for (const rev of revisions) {
    const parentId = Number(rev.parentId ?? 0);
    if (!revsByParent.has(parentId)) revsByParent.set(parentId, []);
    revsByParent.get(parentId).push(rev);
  }

  /** @type {Array<Record<string, unknown>>} */
  const indexRows = [];
  /** @type {Array<Record<string, unknown>>} */
  const changeRows = [];
  let blobsWritten = 0;
  let revisionsAppended = 0;
  /** @type {Record<string, number>} */
  const countsByPostType = {};

  const seenKeys = new Set();
  for (const raw of rawItems) {
    const item = normalizeItem(raw);
    assertNoAcf(item);
    const key = `${item.postType}-${item.id}`;
    seenKeys.add(key);
    countsByPostType[item.postType] = (countsByPostType[item.postType] || 0) + 1;

    const prevIndex = prevByKey.get(key) || null;
    const prevItemPath = path.join(paths.itemsDir, `${key}.json`);
    let before = null;
    if (fs.existsSync(prevItemPath)) {
      const prevItem = readJson(prevItemPath);
      if (prevItem) before = normalizeItem(prevItem);
    } else if (prevIndex) {
      const prevSha = String(prevIndex.blobSha256 || "");
      if (prevSha) {
        const prevBlob = readJson(path.join(paths.base, blobRelPath(prevSha)));
        if (prevBlob) before = normalizeItem(prevBlob);
      }
    }

    const blobPath = path.join(paths.base, blobRelPath(item.blobSha256));
    if (!fs.existsSync(blobPath)) {
      writeJson(blobPath, blobDocument(item));
      blobsWritten += 1;
    }
    writeJson(path.join(paths.itemsDir, `${key}.json`), {
      ...item,
      latestRevisionAt: item.modifiedGmt || pulledAt,
    });

    const diff = diffItems(before, item);
    if (diff.event !== "unchanged") {
      const revEntry = {
        timestamp: pulledAt,
        source: "nightly_diff",
        actor: "archive:sites",
        action: diff.event,
        wpRevisionId: 0,
        blobSha256: item.blobSha256,
        prevBlobSha256: before ? String(before.blobSha256 || "") : "",
        changedFields: diff.changedFields,
      };
      appendJsonl(path.join(paths.revisionsDir, `${key}.jsonl`), [revEntry]);
      revisionsAppended += 1;
      changeRows.push({
        timestamp: pulledAt,
        date: pulledAt.slice(0, 10),
        postId: item.id,
        postType: item.postType,
        url: item.url,
        slug: item.slug,
        event: diff.event,
        source: "nightly_diff",
        actor: "archive:sites",
        action: diff.event,
        changedFields: diff.changedFields,
        fieldDiffs: diff.fieldDiffs,
        blobSha256: item.blobSha256,
        prevBlobSha256: before ? String(before.blobSha256 || "") : "",
      });
    }

    const wpRevs = revsByParent.get(item.id) || [];
    if (wpRevs.length) {
      const ingested = ingestWpRevisions(item, wpRevs);
      const existing = loadJsonl(path.join(paths.revisionsDir, `${key}.jsonl`));
      const existingWpIds = new Set(
        existing.map((r) => Number(r.wpRevisionId || 0)).filter((n) => n > 0),
      );
      /** @type {Array<Record<string, unknown>>} */
      const newRevs = [];
      for (const { blob, revision } of ingested) {
        const wpId = Number(revision.wpRevisionId || 0);
        if (wpId > 0 && existingWpIds.has(wpId)) continue;
        const bPath = path.join(paths.base, blobRelPath(String(blob.sha256)));
        if (!fs.existsSync(bPath)) {
          writeJson(bPath, blob);
          blobsWritten += 1;
        }
        newRevs.push(revision);
      }
      if (newRevs.length) {
        appendJsonl(path.join(paths.revisionsDir, `${key}.jsonl`), newRevs);
        revisionsAppended += newRevs.length;
      }
    }

    const revCount = loadJsonl(path.join(paths.revisionsDir, `${key}.jsonl`)).length;
    indexRows.push({
      id: item.id,
      postType: item.postType,
      status: item.status,
      slug: item.slug,
      url: item.url,
      title: item.title,
      modifiedGmt: item.modifiedGmt,
      contentSha256: item.contentSha256,
      metaSha256: item.metaSha256,
      blobSha256: item.blobSha256,
      revisionCount: revCount,
      lastChangedAt: diff.event !== "unchanged" ? pulledAt : String(prevIndex?.lastChangedAt || item.modifiedGmt || pulledAt),
      deletedAt: null,
    });
  }

  // Deletions: previous index keys not seen
  for (const [key, prev] of prevByKey) {
    if (seenKeys.has(key)) continue;
    const deletedAt = pulledAt;
    indexRows.push({
      ...prev,
      deletedAt,
      lastChangedAt: deletedAt,
    });
    changeRows.push({
      timestamp: pulledAt,
      date: pulledAt.slice(0, 10),
      postId: Number(prev.id || 0),
      postType: String(prev.postType || "post"),
      url: String(prev.url || ""),
      slug: String(prev.slug || ""),
      event: "deleted",
      source: "nightly_diff",
      actor: "archive:sites",
      action: "deleted",
      changedFields: ["deleted"],
      fieldDiffs: {},
      blobSha256: "",
      prevBlobSha256: String(prev.blobSha256 || ""),
    });
    appendJsonl(path.join(paths.revisionsDir, `${key}.jsonl`), [
      {
        timestamp: pulledAt,
        source: "nightly_diff",
        actor: "archive:sites",
        action: "deleted",
        wpRevisionId: 0,
        blobSha256: "",
        prevBlobSha256: String(prev.blobSha256 || ""),
        changedFields: ["deleted"],
      },
    ]);
    revisionsAppended += 1;
  }

  indexRows.sort((a, b) => `${a.postType}:${a.id}`.localeCompare(`${b.postType}:${b.id}`));
  const indexBody = indexRows.map((r) => JSON.stringify(r)).join("\n") + (indexRows.length ? "\n" : "");
  fs.writeFileSync(paths.index, indexBody, "utf8");
  appendJsonl(paths.changes, changeRows);

  const prevManifest = readJson(paths.manifest) || {};
  const totalBlobs = countFiles(paths.blobsDir);
  const totalRevisions = countJsonlLines(paths.revisionsDir);
  const totalChanges = loadJsonl(paths.changes).length;

  const manifest = {
    schemaVersion: SCHEMA_VERSION,
    siteId: site.siteId,
    slug,
    domain: site.domain || site.siteUrl || "",
    name: site.name || "",
    lastPulledAt: pulledAt,
    lastPullStatus: status,
    lastError: error,
    countsByPostType,
    totalItems: indexRows.filter((r) => !r.deletedAt).length,
    totalBlobs,
    totalRevisions,
    totalChanges,
    blobsWrittenThisRun: blobsWritten,
    revisionsAppendedThisRun: revisionsAppended,
    changesThisRun: changeRows.length,
    previousPulledAt: prevManifest.lastPulledAt || null,
  };
  writeJson(paths.manifest, manifest);

  return {
    slug,
    manifest,
    blobsWritten,
    revisionsAppended,
    changesThisRun: changeRows.length,
    totalItems: manifest.totalItems,
  };
}

/**
 * @param {string} dir
 */
function countFiles(dir) {
  if (!fs.existsSync(dir)) return 0;
  let n = 0;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.isDirectory()) n += countFiles(path.join(dir, ent.name));
    else if (ent.isFile()) n += 1;
  }
  return n;
}

/**
 * @param {string} dir
 */
function countJsonlLines(dir) {
  if (!fs.existsSync(dir)) return 0;
  let n = 0;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!ent.isFile() || !ent.name.endsWith(".jsonl")) continue;
    n += loadJsonl(path.join(dir, ent.name)).length;
  }
  return n;
}
