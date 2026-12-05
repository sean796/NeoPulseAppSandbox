/**
 * Semrush archive harvest waves 1-4.
 */

import fs from "node:fs";
import { monthKey } from "./budget-guard.mjs";
import {
  BLINDS_QUESTION_SEEDS,
  BLINDS_SEEDS,
  cleanDomain,
  databaseFromProfile,
  isBlindsClientSlug,
  isMarketplaceDomain,
  rotateSeeds,
} from "./blinds-seeds.mjs";
import {
  COMPETITOR_COLUMNS,
  DOMAIN_ORGANIC_COLUMNS,
  DOMAIN_RANK_COLUMNS,
  DOMAIN_RANK_HISTORY_COLUMNS,
  buildRankedDoc,
  PHRASE_FULLSEARCH_COLUMNS,
  PHRASE_QUESTIONS_COLUMNS,
  estimateUnits,
  normalizeCompetitorRow,
  normalizeKeywordRow,
  paginationParams,
  parseSemrushCsv,
  parseTrackingReport,
  requestReport,
  requestTrackingReport,
  listTrackingCampaigns,
} from "./semrush-api.mjs";
import {
  clientSemrushPaths,
  cursorKey,
  filterByMinVolume,
  getCursor,
  mergeKeywordRows,
  setCursor,
  writeDomainSnapshot,
  writeJson,
  writeJsonl,
} from "./merge-store.mjs";

export const PAGE_SIZE = 500;
export const MIN_VOLUME = 10;
export const CLIENT_ORGANIC_LIMIT = 500;
export const RANKED_HISTORY_MONTHS = 24;
export const COMPETITORS_PER_CLIENT = 25;
export const SEEDS_PER_DB_PER_RUN = 12;
export const QUESTION_SEEDS_PER_DB = 8;
export const WAVE2_PAGES_PER_DOMAIN = 2;

/**
 * Wave 1 — all clients.
 */
export async function runWave1(ctx) {
  const {
    apiKey,
    guard,
    clients,
    blocked,
    dryRun,
    log,
    root,
    cursors,
    kwUs,
    kwCa,
    localCompetitorsUs,
    localCompetitorsCa,
    nowIso,
  } = ctx;
  let rowsAdded = 0;
  /** @type {string[]} */
  const clientsArchived = [];
  const thisMonth = monthKey(nowIso);

  for (const client of clients) {
    if (guard.getStopReason()) break;
    const slug = client.slug;
    const domain = cleanDomain(client.domain || client.siteUrl);
    if (!domain) {
      log(`  skip ${slug}: no domain`);
      continue;
    }
    const database = databaseFromProfile(client);
    const kwMap = database === "ca" ? kwCa : kwUs;
    const paths = clientSemrushPaths(root, slug);
    fs.mkdirSync(paths.base, { recursive: true });
    log(`  client ${slug} domain=${domain} db=${database}`);
    const organicCursorKey = cursorKey("1", database, `organic:${domain}`);
    const organicCur = getCursor(cursors, organicCursorKey);
    const organicDoneThisMonth =
      organicCur.exhausted && monthKey(organicCur.lastFetchedAt || "") === thisMonth;

    // Position tracking (once / month style: full pull, capped by budget)
    const projectId = String(
      client.semrushPositionTrackingProjectId || client.semrushSiteAuditProjectId || "",
    ).trim();
    /** @type {Array<object>} */
    let ptRows = [];
    if (projectId && !dryRun) {
      try {
        const est = estimateUnits("tracking_position_organic", 200, 200);
        guard.assertAfford(est);
        const campaigns = await listTrackingCampaigns(apiKey, projectId);
        const campaign =
          campaigns.find((c) => String(c.id || "").includes("_")) || campaigns[0];
        const campaignPath = campaign?.id
          ? String(campaign.id)
          : `${projectId}_${String(client.semrushPositionTrackingCampaignId || "").split("_").pop() || ""}`;
        if (campaignPath && !campaignPath.endsWith("_")) {
          const mask = `*.${domain}/*`;
          const body = await requestTrackingReport(apiKey, campaignPath, {
            url: mask,
            display_limit: 500,
            linktype_filter: 0,
          });
          const parsed = parseTrackingReport(body);
          ptRows = parsed
            .map((row) =>
              normalizeKeywordRow(row, {
                database,
                source: `pt:${slug}`,
                domain,
              }),
            )
            .filter(Boolean);
          // tracking billed per keyword
          guard.recordSpend(estimateUnits("tracking_position_organic", ptRows.length || 1, ptRows.length || 1));
          writeJsonl(paths.positionTracking, ptRows, (r) => String(r.keywordKey || ""));
          rowsAdded += mergeKeywordRows(kwMap, ptRows, nowIso);
        }
      } catch (err) {
        if (String(err?.message || "").startsWith("Budget guard stop:")) throw err;
        log(`    PT skip: ${err.message || err}`);
        writeJsonl(paths.positionTracking, [], (r) => String(r.keywordKey || ""));
      }
    } else if (dryRun) {
      log(`    dry-run PT projectId=${projectId || "none"}`);
      writeJsonl(paths.positionTracking, [], (r) => String(r.keywordKey || ""));
    } else {
      writeJsonl(paths.positionTracking, [], (r) => String(r.keywordKey || ""));
    }

    // domain_organic for client (once per month via cursor)
    /** @type {Array<object>} */
    let organicRows = [];
    const organicEst = estimateUnits("domain_organic", CLIENT_ORGANIC_LIMIT);
    if (dryRun) {
      log(`    dry-run domain_organic est=${organicEst}`);
    } else if (organicDoneThisMonth) {
      log(`    organic skip: already fetched ${thisMonth}`);
    } else {
      guard.assertAfford(organicEst);
      try {
        const csv = await requestReport(apiKey, {
          type: "domain_organic",
          database,
          domain,
          ...paginationParams(0, CLIENT_ORGANIC_LIMIT),
          display_sort: "tr_desc",
          export_columns: DOMAIN_ORGANIC_COLUMNS,
          display_filter: `+|Nq|Gt|${MIN_VOLUME - 1}`,
        });
        const parsed = parseSemrushCsv(csv);
        organicRows = filterByMinVolume(
          parsed
            .map((row) =>
              normalizeKeywordRow(row, {
                database,
                source: `organic:${slug}`,
                domain,
              }),
            )
            .filter(Boolean),
          MIN_VOLUME,
        );
        guard.recordSpend(estimateUnits("domain_organic", Math.max(parsed.length, 1)));
        writeJsonl(paths.organic, organicRows, (r) => String(r.keywordKey || ""));
        writeDomainSnapshot(root, database, domain, organicRows);
        try {
          guard.assertAfford(estimateUnits("domain_rank", 1) + estimateUnits("domain_rank_history", RANKED_HISTORY_MONTHS));
          const [rankCsv, historyCsv] = await Promise.all([
            requestReport(apiKey, { type: "domain_rank", database, domain, display_limit: 1, export_columns: DOMAIN_RANK_COLUMNS }),
            requestReport(apiKey, {
              type: "domain_rank_history",
              database,
              domain,
              display_limit: RANKED_HISTORY_MONTHS,
              display_sort: "dt_desc",
              export_columns: DOMAIN_RANK_HISTORY_COLUMNS,
            }),
          ]);
          const ranked = buildRankedDoc({ domain, database, rankCsv, historyCsv, organicRows, nowIso });
          guard.recordSpend(estimateUnits("domain_rank", 1) + estimateUnits("domain_rank_history", Math.max(ranked.history.length, 1)));
          writeJson(paths.ranked, ranked);
        } catch (err) {
          if (String(err?.message || "").startsWith("Budget guard stop:")) throw err;
          log(`    ranked error: ${err.message || err}`);
        }
        rowsAdded += mergeKeywordRows(kwMap, organicRows, nowIso);
        setCursor(cursors, organicCursorKey, {
          nextOffset: CLIENT_ORGANIC_LIMIT,
          exhausted: true,
          lastFetchedAt: nowIso,
        });
      } catch (err) {
        if (String(err?.message || "").startsWith("Budget guard stop:")) throw err;
        log(`    organic error: ${err.message || err}`);
        writeJsonl(paths.organic, [], (r) => String(r.keywordKey || ""));
      }
    }

    // blinds competitors
    /** @type {Array<object>} */
    let competitorRows = [];
    const competitorsCursorKey = cursorKey("1", database, `competitors:${domain}`);
    const competitorsCur = getCursor(cursors, competitorsCursorKey);
    const competitorsDoneThisMonth =
      competitorsCur.exhausted && monthKey(competitorsCur.lastFetchedAt || "") === thisMonth;
    if (isBlindsClientSlug(slug)) {
      const est = estimateUnits("domain_organic_organic", COMPETITORS_PER_CLIENT);
      if (dryRun) {
        log(`    dry-run domain_organic_organic est=${est}`);
      } else if (competitorsDoneThisMonth) {
        log(`    competitors skip: already fetched ${thisMonth}`);
        if (fs.existsSync(paths.competitors)) {
          try {
            const prior = JSON.parse(fs.readFileSync(paths.competitors, "utf8"));
            competitorRows = Array.isArray(prior?.rows) ? prior.rows : [];
            const set = database === "ca" ? localCompetitorsCa : localCompetitorsUs;
            for (const r of competitorRows) if (r?.domain) set.add(r.domain);
          } catch {
            /* keep empty */
          }
        }
      } else {
        try {
          guard.assertAfford(est);
          const csv = await requestReport(apiKey, {
            type: "domain_organic_organic",
            database,
            domain,
            display_limit: COMPETITORS_PER_CLIENT,
            display_sort: "np_desc",
            export_columns: COMPETITOR_COLUMNS,
          });
          const parsed = parseSemrushCsv(csv);
          competitorRows = parsed
            .map(normalizeCompetitorRow)
            .filter(Boolean)
            .filter((r) => r.domain !== domain)
            .filter((r) => !isMarketplaceDomain(r.domain, blocked));
          guard.recordSpend(estimateUnits("domain_organic_organic", Math.max(parsed.length, 1)));
          const set = database === "ca" ? localCompetitorsCa : localCompetitorsUs;
          for (const r of competitorRows) set.add(r.domain);
          setCursor(cursors, competitorsCursorKey, {
            nextOffset: COMPETITORS_PER_CLIENT,
            exhausted: true,
            lastFetchedAt: nowIso,
          });
        } catch (err) {
          if (String(err?.message || "").startsWith("Budget guard stop:")) throw err;
          log(`    competitors error: ${err.message || err}`);
        }
      }
    }
    writeJson(paths.competitors, {
      seedDomain: domain,
      database,
      rows: competitorRows,
      fetchedAt: nowIso,
    });

    clientsArchived.push(slug);
  }

  return { rowsAdded, clientsArchived };
}

/**
 * Wave 2 — competitor organic pagination.
 */
export async function runWave2(ctx) {
  const {
    apiKey,
    guard,
    dryRun,
    log,
    root,
    cursors,
    kwUs,
    kwCa,
    localCompetitorsUs,
    localCompetitorsCa,
    blocked,
    nowIso,
  } = ctx;
  let rowsAdded = 0;

  /** @type {Array<{ database: "us"|"ca", domain: string }>} */
  const targets = [];
  for (const d of [...localCompetitorsUs].sort()) {
    if (!isMarketplaceDomain(d, blocked)) targets.push({ database: "us", domain: d });
  }
  for (const d of [...localCompetitorsCa].sort()) {
    if (!isMarketplaceDomain(d, blocked)) targets.push({ database: "ca", domain: d });
  }

  log(`  wave2 targets=${targets.length}`);

  for (const t of targets) {
    if (guard.getStopReason()) break;
    const key = cursorKey("2", t.database, t.domain);
    const cur = getCursor(cursors, key);
    if (cur.exhausted) continue;

    const kwMap = t.database === "ca" ? kwCa : kwUs;
    let pages = 0;
    let offset = cur.nextOffset;

    while (pages < WAVE2_PAGES_PER_DOMAIN) {
      const est = estimateUnits("domain_organic", PAGE_SIZE);
      if (dryRun) {
        log(`    dry-run ${t.database}/${t.domain} offset=${offset} est=${est}`);
        setCursor(cursors, key, {
          nextOffset: offset + PAGE_SIZE,
          exhausted: false,
          lastFetchedAt: nowIso,
        });
        break;
      }
      guard.assertAfford(est);

      try {
        const csv = await requestReport(apiKey, {
          type: "domain_organic",
          database: t.database,
          domain: t.domain,
          ...paginationParams(offset, PAGE_SIZE),
          display_sort: "tr_desc",
          export_columns: DOMAIN_ORGANIC_COLUMNS,
          display_filter: `+|Nq|Gt|${MIN_VOLUME - 1}`,
        });
        const parsed = parseSemrushCsv(csv);
        const rows = filterByMinVolume(
          parsed
            .map((row) =>
              normalizeKeywordRow(row, {
                database: t.database,
                source: `competitor:${t.domain}`,
                domain: t.domain,
              }),
            )
            .filter(Boolean),
          MIN_VOLUME,
        );
        guard.recordSpend(estimateUnits("domain_organic", Math.max(parsed.length, 1)));
        rowsAdded += mergeKeywordRows(kwMap, rows, nowIso);
        writeDomainSnapshot(root, t.database, t.domain, rows);

        const exhausted = parsed.length < PAGE_SIZE;
        offset += PAGE_SIZE;
        setCursor(cursors, key, {
          nextOffset: offset,
          exhausted,
          lastFetchedAt: nowIso,
        });
        pages += 1;
        if (exhausted) break;
      } catch (err) {
        if (String(err?.message || "").startsWith("Budget guard stop:")) throw err;
        log(`    ${t.domain} error: ${err.message || err}`);
        setCursor(cursors, key, {
          nextOffset: offset,
          exhausted: false,
          lastFetchedAt: nowIso,
          meta: { lastError: String(err.message || err).slice(0, 200) },
        });
        break;
      }
    }
  }

  return { rowsAdded };
}

/**
 * Wave 3 — phrase_fullsearch seeds.
 */
export async function runWave3(ctx) {
  const { apiKey, guard, dryRun, log, cursors, kwUs, kwCa, nowIso } = ctx;
  let rowsAdded = 0;
  const seedCursorKey = cursorKey("3", "meta", "seed-index");
  const seedCur = getCursor(cursors, seedCursorKey);
  const seedIndex = seedCur.nextOffset;

  for (const database of /** @type {const} */ (["us", "ca"])) {
    const seeds = rotateSeeds(BLINDS_SEEDS, seedIndex, SEEDS_PER_DB_PER_RUN);
    const kwMap = database === "ca" ? kwCa : kwUs;
    for (const phrase of seeds) {
      if (guard.getStopReason()) break;
      const key = cursorKey("3", database, phrase);
      const cur = getCursor(cursors, key);
      if (cur.exhausted) continue;
      const offset = cur.nextOffset;
      const est = estimateUnits("phrase_fullsearch", PAGE_SIZE);
      if (dryRun) {
        log(`    dry-run fullsearch ${database}/${phrase} offset=${offset} est=${est}`);
        setCursor(cursors, key, {
          nextOffset: offset + PAGE_SIZE,
          exhausted: false,
          lastFetchedAt: nowIso,
        });
        continue;
      }
      guard.assertAfford(est);
      try {
        const csv = await requestReport(apiKey, {
          type: "phrase_fullsearch",
          database,
          phrase,
          ...paginationParams(offset, PAGE_SIZE),
          display_sort: "nq_desc",
          export_columns: PHRASE_FULLSEARCH_COLUMNS,
          display_filter: `+|Nq|Gt|${MIN_VOLUME - 1}`,
        });
        const parsed = parseSemrushCsv(csv);
        const rows = filterByMinVolume(
          parsed
            .map((row) =>
              normalizeKeywordRow(row, {
                database,
                source: `fullsearch:${phrase}`,
              }),
            )
            .filter(Boolean),
          MIN_VOLUME,
        );
        guard.recordSpend(estimateUnits("phrase_fullsearch", Math.max(parsed.length, 1)));
        rowsAdded += mergeKeywordRows(kwMap, rows, nowIso);
        setCursor(cursors, key, {
          nextOffset: offset + PAGE_SIZE,
          exhausted: parsed.length < PAGE_SIZE,
          lastFetchedAt: nowIso,
        });
      } catch (err) {
        if (String(err?.message || "").startsWith("Budget guard stop:")) throw err;
        log(`    fullsearch ${phrase}: ${err.message || err}`);
      }
    }
  }

  setCursor(cursors, seedCursorKey, {
    nextOffset: seedIndex + SEEDS_PER_DB_PER_RUN,
    exhausted: false,
    lastFetchedAt: nowIso,
  });

  return { rowsAdded };
}

/**
 * Wave 4 — phrase_questions.
 */
export async function runWave4(ctx) {
  const { apiKey, guard, dryRun, log, cursors, qUs, qCa, nowIso } = ctx;
  let rowsAdded = 0;
  const seedCursorKey = cursorKey("4", "meta", "seed-index");
  const seedCur = getCursor(cursors, seedCursorKey);
  const seedIndex = seedCur.nextOffset;

  for (const database of /** @type {const} */ (["us", "ca"])) {
    const seeds = rotateSeeds(BLINDS_QUESTION_SEEDS, seedIndex, QUESTION_SEEDS_PER_DB);
    const qMap = database === "ca" ? qCa : qUs;
    for (const phrase of seeds) {
      if (guard.getStopReason()) break;
      const key = cursorKey("4", database, phrase);
      const cur = getCursor(cursors, key);
      if (cur.exhausted) continue;
      const offset = cur.nextOffset;
      const est = estimateUnits("phrase_questions", Math.min(PAGE_SIZE, 200));
      const limit = 200;
      if (dryRun) {
        log(`    dry-run questions ${database}/${phrase} offset=${offset} est=${est}`);
        setCursor(cursors, key, {
          nextOffset: offset + limit,
          exhausted: false,
          lastFetchedAt: nowIso,
        });
        continue;
      }
      guard.assertAfford(est);
      try {
        const csv = await requestReport(apiKey, {
          type: "phrase_questions",
          database,
          phrase,
          ...paginationParams(offset, limit),
          display_sort: "nq_desc",
          export_columns: PHRASE_QUESTIONS_COLUMNS,
        });
        const parsed = parseSemrushCsv(csv);
        const rows = parsed
          .map((row) =>
            normalizeKeywordRow(row, {
              database,
              source: `questions:${phrase}`,
            }),
          )
          .filter(Boolean);
        guard.recordSpend(estimateUnits("phrase_questions", Math.max(parsed.length, 1)));
        rowsAdded += mergeKeywordRows(qMap, rows, nowIso);
        setCursor(cursors, key, {
          nextOffset: offset + limit,
          exhausted: parsed.length < limit,
          lastFetchedAt: nowIso,
        });
      } catch (err) {
        if (String(err?.message || "").startsWith("Budget guard stop:")) throw err;
        log(`    questions ${phrase}: ${err.message || err}`);
      }
    }
  }

  setCursor(cursors, seedCursorKey, {
    nextOffset: seedIndex + QUESTION_SEEDS_PER_DB,
    exhausted: false,
    lastFetchedAt: nowIso,
  });

  return { rowsAdded };
}

