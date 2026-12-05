import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  assertNoAcf,
  blobDocument,
  blobRelPath,
  diffItems,
  ingestWpRevisions,
  normalizeItem,
  sha256Json,
} from "../diff-engine.mjs";
import { archivePaths, loadJsonl, mergeSitePull, readJson } from "../store.mjs";
import { assertNoSecretsInFiles } from "../../seo-data-export/transform.mjs";

/** @type {string[]} */
const tempDirs = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function tempRoot() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "site-archive-"));
  tempDirs.push(dir);
  return dir;
}

function sampleItem(overrides = {}) {
  return normalizeItem({
    id: 42,
    postType: "post",
    status: "publish",
    slug: "hello-world",
    url: "https://example.com/blog/hello-world/",
    title: "Hello World",
    excerpt: "Intro",
    content: "<p>Body one</p>",
    authorId: 1,
    authorName: "Sean",
    dateGmt: "2024-01-01 00:00:00",
    modifiedGmt: "2024-01-02 00:00:00",
    categories: ["News"],
    tags: ["a"],
    pulseSeo: {
      seo_title: "Hello SEO",
      meta_description: "Desc",
      keyword_focus: "hello",
    },
    acf: { should: "never survive" },
    ...overrides,
  });
}

describe("site archive diff engine", () => {
  it("normalizes Pulse SEO only and strips ACF", () => {
    const item = sampleItem();
    expect(item.pulseSeo.seo_title).toBe("Hello SEO");
    expect(item).not.toHaveProperty("acf");
    expect(() => assertNoAcf(item)).not.toThrow();
    expect(() => assertNoAcf({ acf: { x: 1 } })).toThrow(/ACF key forbidden/);
  });

  it("deduplicates identical blobs by SHA-256", () => {
    const a = sampleItem();
    const b = sampleItem();
    expect(a.blobSha256).toBe(b.blobSha256);
    expect(blobRelPath(a.blobSha256)).toMatch(/^blobs\/[0-9a-f]{2}\/[0-9a-f]{64}\.json$/);
    const doc = blobDocument(a);
    expect(doc.sha256).toBe(a.blobSha256);
    expect(sha256Json({ ...doc, sha256: "" })).toBe(a.blobSha256);
  });

  it("computes field diffs and events", () => {
    const before = sampleItem();
    const after = sampleItem({
      content: "<p>Body two</p>",
      pulseSeo: {
        seo_title: "Hello SEO",
        meta_description: "Desc changed",
        keyword_focus: "hello",
      },
    });
    const diff = diffItems(before, after);
    expect(diff.event).toBe("updated");
    expect(diff.changedFields).toContain("content");
    expect(diff.changedFields).toContain("pulseSeo.meta_description");
    expect(diffItems(null, after).event).toBe("created");
    expect(diffItems(before, null).event).toBe("deleted");
    expect(diffItems(before, sampleItem({ status: "draft" })).event).toBe("status_changed");
  });

  it("ingests WP revisions into blob timeline", () => {
    const parent = sampleItem();
    const rows = ingestWpRevisions(parent, [
      {
        wpRevisionId: 9,
        parentId: 42,
        title: "Hello World",
        content: "<p>Rev 1</p>",
        excerpt: "",
        dateGmt: "2024-01-01 12:00:00",
        modifiedGmt: "2024-01-01 12:00:00",
      },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0].revision.source).toBe("wp_revision");
    expect(rows[0].blob.sha256).toHaveLength(64);
  });
});

describe("site archive store", () => {
  it("writes manifest, index, blobs, revisions, changes without secrets", () => {
    const root = tempRoot();
    const first = mergeSitePull({
      root,
      site: { siteId: "site-1", slug: "blind-magic", domain: "https://blindmagic.com", name: "Blind Magic" },
      items: [sampleItem()],
      revisions: [
        {
          wpRevisionId: 9,
          parentId: 42,
          title: "Hello World",
          content: "<p>Rev 1</p>",
          excerpt: "",
          dateGmt: "2024-01-01 12:00:00",
          modifiedGmt: "2024-01-01 12:00:00",
        },
      ],
      pulledAt: "2024-06-01T00:00:00.000Z",
    });
    expect(first.totalItems).toBe(1);
    expect(first.blobsWritten).toBeGreaterThanOrEqual(1);

    const paths = archivePaths(root, "blind-magic");
    const manifest = readJson(paths.manifest);
    expect(manifest.lastPullStatus).toBe("ok");
    expect(manifest.totalItems).toBe(1);

    const second = mergeSitePull({
      root,
      site: { siteId: "site-1", slug: "blind-magic", domain: "https://blindmagic.com", name: "Blind Magic" },
      items: [sampleItem({ content: "<p>Body two</p>" })],
      revisions: [],
      pulledAt: "2024-06-02T00:00:00.000Z",
    });
    expect(second.changesThisRun).toBe(1);
    const changes = loadJsonl(paths.changes);
    expect(changes.some((c) => c.event === "updated" || c.event === "created")).toBe(true);

    const deleted = mergeSitePull({
      root,
      site: { siteId: "site-1", slug: "blind-magic", domain: "https://blindmagic.com", name: "Blind Magic" },
      items: [],
      revisions: [],
      pulledAt: "2024-06-03T00:00:00.000Z",
    });
    expect(deleted.changesThisRun).toBe(1);
    expect(loadJsonl(paths.changes).some((c) => c.event === "deleted")).toBe(true);

    const err = mergeSitePull({
      root,
      site: { siteId: "site-1", slug: "blind-magic", domain: "https://blindmagic.com", name: "Blind Magic" },
      items: [],
      status: "error",
      error: "Neo MCP down",
      pulledAt: "2024-06-04T00:00:00.000Z",
    });
    expect(err.manifest.lastPullStatus).toBe("error");
    expect(err.manifest.lastError).toBe("Neo MCP down");
    // Error must not wipe index / invent more deletions
    expect(loadJsonl(paths.index).length).toBeGreaterThan(0);

    /** @type {Map<string, string>} */
    const files = new Map();
    for (const rel of [
      "clients/blind-magic/archive/manifest.json",
      "clients/blind-magic/archive/index.jsonl",
      "clients/blind-magic/archive/changes.jsonl",
    ]) {
      files.set(rel, fs.readFileSync(path.join(root, rel), "utf8"));
    }
    expect(() => assertNoSecretsInFiles(files)).not.toThrow();
  });
});
