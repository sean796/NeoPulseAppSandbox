/**
 * Orchestrate site archive pulls via hub POST /api/site-archive/pull.
 * Isolates per-site errors so one failure does not block the portfolio.
 */

import fs from "node:fs";
import path from "node:path";
import { assertNoSecretsInFiles, clientSlugFromName, hostFromUrl } from "../seo-data-export/transform.mjs";
import { mergeSitePull, archivePaths, readJson } from "./store.mjs";

/**
 * @param {{
 *   hub: ReturnType<import("../seo-data-export/hub-client.mjs").createHubClient>,
 *   root: string,
 *   siteFilter?: string|null,
 *   includeRevisions?: boolean,
 *   dryRun?: boolean,
 *   log?: (msg: string) => void,
 * }} opts
 */
export async function runSiteArchive(opts) {
  const {
    hub,
    root,
    siteFilter = null,
    includeRevisions = true,
    dryRun = false,
    log = console.log,
  } = opts;

  fs.mkdirSync(root, { recursive: true });

  const props = await hub.getProperties();
  const sites = Array.isArray(props?.sites) ? props.sites : Array.isArray(props) ? props : [];
  if (!sites.length) {
    throw new Error("No Integrations sites returned from hub properties load.");
  }

  /** @type {Array<{ siteId: string, slug: string, name: string, siteUrl: string }>} */
  const targets = [];
  for (const site of sites) {
    if (!site || typeof site !== "object") continue;
    const siteId = String(site.id || site.siteId || "").trim();
    const name = String(site.name || "").trim();
    const siteUrl = String(site.siteUrl || site.url || "").trim();
    const host = hostFromUrl(siteUrl);
    const slug = String(site.slug || "").trim()
      || (name ? clientSlugFromName(name) : "")
      || (host ? host.replace(/\./g, "-") : "")
      || siteId;
    if (!siteId) continue;
    if (siteFilter) {
      const f = siteFilter.toLowerCase().replace(/\s+/g, "-");
      const nameKey = name.toLowerCase().replace(/\s+/g, "-");
      if (
        slug.toLowerCase() !== f &&
        siteId.toLowerCase() !== f &&
        nameKey !== f &&
        name.toLowerCase() !== siteFilter.toLowerCase() &&
        !siteUrl.toLowerCase().includes(siteFilter.toLowerCase()) &&
        !host.includes(siteFilter.toLowerCase())
      ) {
        continue;
      }
    }
    targets.push({
      siteId,
      slug,
      name: name || slug,
      siteUrl,
    });
  }

  if (!targets.length) {
    throw new Error(siteFilter ? `No sites matched filter: ${siteFilter}` : "No sites to archive.");
  }

  log(`Archiving ${targets.length} site(s) → ${root}`);

  /** @type {Array<Record<string, unknown>>} */
  const results = [];
  /** @type {Map<string, string>} */
  const writtenFiles = new Map();

  for (const target of targets) {
    const pulledAt = new Date().toISOString();
    log(`— ${target.slug} (${target.siteId})`);
    try {
      const pulled = await hub.pullSiteArchive({
        siteId: target.siteId,
        includeRevisions,
      });
      if (!pulled?.ok) {
        const err = String(pulled?.error || "pull failed");
        log(`  ERROR: ${err}`);
        if (!dryRun) {
          const merge = mergeSitePull({
            root,
            site: {
              siteId: target.siteId,
              slug: target.slug,
              domain: target.siteUrl,
              siteUrl: target.siteUrl,
              name: target.name,
            },
            items: [],
            revisions: [],
            pulledAt,
            status: "error",
            error: err,
          });
          results.push({ ok: false, slug: target.slug, error: err, manifest: merge.manifest });
        } else {
          results.push({ ok: false, slug: target.slug, error: err, dryRun: true });
        }
        continue;
      }

      const siteMeta = pulled.site && typeof pulled.site === "object" ? pulled.site : {};
      const slug = String(siteMeta.slug || target.slug);
      const items = Array.isArray(pulled.items) ? pulled.items : [];
      const revisions = Array.isArray(pulled.revisions) ? pulled.revisions : [];
      log(`  items=${items.length} revisions=${revisions.length}`);

      if (dryRun) {
        // Still merge into a temp preview under root so smoke checks can inspect files.
        const merge = mergeSitePull({
          root,
          site: {
            siteId: target.siteId,
            slug,
            domain: String(siteMeta.domain || target.siteUrl || ""),
            siteUrl: String(siteMeta.siteUrl || target.siteUrl || ""),
            name: String(siteMeta.name || target.name || ""),
          },
          items,
          revisions,
          pulledAt,
          status: "ok",
          error: null,
        });
        results.push({
          ok: true,
          slug,
          dryRun: true,
          totalItems: merge.totalItems,
          blobsWritten: merge.blobsWritten,
          changesThisRun: merge.changesThisRun,
          revisionsAppended: merge.revisionsAppended,
        });
        collectArchiveFiles(root, slug, writtenFiles);
        continue;
      }

      const merge = mergeSitePull({
        root,
        site: {
          siteId: target.siteId,
          slug,
          domain: String(siteMeta.domain || target.siteUrl || ""),
          siteUrl: String(siteMeta.siteUrl || target.siteUrl || ""),
          name: String(siteMeta.name || target.name || ""),
        },
        items,
        revisions,
        pulledAt,
        status: "ok",
        error: null,
      });
      collectArchiveFiles(root, slug, writtenFiles);
      results.push({
        ok: true,
        slug,
        totalItems: merge.totalItems,
        blobsWritten: merge.blobsWritten,
        changesThisRun: merge.changesThisRun,
        revisionsAppended: merge.revisionsAppended,
        manifest: merge.manifest,
      });
      log(
        `  ok items=${merge.totalItems} blobs+${merge.blobsWritten} revs+${merge.revisionsAppended} changes+${merge.changesThisRun}`,
      );
    } catch (err) {
      const msg = String(err?.message || err);
      log(`  ERROR: ${msg}`);
      if (!dryRun) {
        try {
          mergeSitePull({
            root,
            site: {
              siteId: target.siteId,
              slug: target.slug,
              domain: target.siteUrl,
              siteUrl: target.siteUrl,
              name: target.name,
            },
            items: [],
            revisions: [],
            pulledAt,
            status: "error",
            error: msg,
          });
        } catch {
          // ignore secondary write failure
        }
      }
      results.push({ ok: false, slug: target.slug, error: msg });
    }
  }

  if (writtenFiles.size > 0) {
    assertNoSecretsInFiles(writtenFiles);
  }

  const okCount = results.filter((r) => r.ok).length;
  const failCount = results.length - okCount;
  log(`Done: ${okCount} ok, ${failCount} failed`);

  return { results, okCount, failCount, root };
}

/**
 * @param {string} root
 * @param {string} slug
 * @param {Map<string, string>} out
 */
function collectArchiveFiles(root, slug, out) {
  const paths = archivePaths(root, slug);
  const baseRel = `clients/${slug}/archive`;
  walkCollect(paths.base, root, out);
  const manifest = readJson(paths.manifest);
  if (manifest) {
    out.set(`${baseRel}/manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);
  }
}

/**
 * @param {string} absDir
 * @param {string} root
 * @param {Map<string, string>} out
 */
function walkCollect(absDir, root, out) {
  if (!fs.existsSync(absDir)) return;
  for (const ent of fs.readdirSync(absDir, { withFileTypes: true })) {
    const abs = path.join(absDir, ent.name);
    if (ent.isDirectory()) {
      walkCollect(abs, root, out);
      continue;
    }
    if (!ent.isFile()) continue;
    if (!/\.(json|jsonl|md|txt)$/i.test(ent.name)) continue;
    const rel = path.relative(root, abs).split(path.sep).join("/");
    out.set(rel, fs.readFileSync(abs, "utf8"));
  }
}
