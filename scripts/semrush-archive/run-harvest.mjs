/**
 * Four-wave Semrush keyword harvest orchestrator.
 * Wave 1: clients PT + organic + blinds competitors
 * Wave 2: blinds competitor domain_organic pagination
 * Wave 3: blinds seed phrase_fullsearch
 * Wave 4: blinds seed phrase_questions
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createBudgetGuard, DEFAULT_MONTHLY_CAP, DEFAULT_RESERVE_FLOOR } from "./budget-guard.mjs";
import {
  NATIONAL_COMPETITORS,
  cleanDomain,
  isBlindsClientSlug,
  portfolioBlockedHosts,
} from "./blinds-seeds.mjs";
import { estimateUnits, requireApiKey } from "./semrush-api.mjs";
import {
  loadCompetitorIndex,
  loadCursorState,
  loadKeywordMap,
  loadQuestionMap,
  saveCompetitorIndex,
  saveCursorState,
  saveKeywordMap,
  saveQuestionMap,
  writeArchiveSchema,
  writeManifest,
} from "./merge-store.mjs";
import {
  CLIENT_ORGANIC_LIMIT,
  COMPETITORS_PER_CLIENT,
  PAGE_SIZE,
  QUESTION_SEEDS_PER_DB,
  SEEDS_PER_DB_PER_RUN,
  WAVE2_PAGES_PER_DOMAIN,
  runWave1,
  runWave2,
  runWave3,
  runWave4,
} from "./harvest-waves.mjs";
import { assertNoSecretsInFiles } from "../seo-data-export/transform.mjs";

/**
 * @param {{
 *   root: string,
 *   env?: NodeJS.ProcessEnv,
 *   monthlyCap?: number,
 *   reserveFloor?: number,
 *   waves?: string[],
 *   dryRun?: boolean,
 *   siteFilter?: string|null,
 *   onProgress?: (msg: string) => void,
 * }} opts
 */
export async function runHarvest(opts) {
  const log = opts.onProgress || ((m) => console.log(m));
  const dryRun = Boolean(opts.dryRun);
  const env = opts.env || process.env;
  const apiKey = dryRun ? "dry-run-key" : requireApiKey(env.SEMRUSH_API_KEY);
  const root = opts.root;
  const waves = normalizeWaves(opts.waves);
  const runId = `run-${new Date().toISOString().replace(/[:.]/g, "-")}`;

  fs.mkdirSync(path.join(root, "semrush"), { recursive: true });

  const guard = createBudgetGuard({
    apiKey,
    root,
    monthlyCap: opts.monthlyCap ?? DEFAULT_MONTHLY_CAP,
    reserveFloor: opts.reserveFloor ?? DEFAULT_RESERVE_FLOOR,
    dryRun,
  });

  const balanceBefore = await guard.refreshBalance();
  log(
    `runId=${runId} dryRun=${dryRun} balance=${balanceBefore} monthSpent=${guard.getMonthSpent()} cap=${guard.monthlyCap} reserve=${guard.reserveFloor}`,
  );

  const clients = loadClientProfiles(root, opts.siteFilter);
  log(`clients=${clients.length} waves=${waves.join(",")}`);

  const cursors = loadCursorState(root);
  const kwUs = loadKeywordMap(root, "us");
  const kwCa = loadKeywordMap(root, "ca");
  const qUs = loadQuestionMap(root, "us");
  const qCa = loadQuestionMap(root, "ca");
  const competitorIndex = loadCompetitorIndex(root);
  /** @type {Set<string>} */
  const localCompetitorsUs = new Set(competitorIndex.us || []);
  /** @type {Set<string>} */
  const localCompetitorsCa = new Set(competitorIndex.ca || []);
  for (const d of NATIONAL_COMPETITORS.us) localCompetitorsUs.add(d);
  for (const d of NATIONAL_COMPETITORS.ca) localCompetitorsCa.add(d);

  const blocked = portfolioBlockedHosts(clients);
  const nowIso = new Date().toISOString();
  let rowsAdded = 0;
  /** @type {string[]} */
  const clientsArchived = [];

  try {
    if (waves.includes("1")) {
      const r = await runWave1({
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
      });
      rowsAdded += r.rowsAdded;
      clientsArchived.push(...r.clientsArchived);
      checkpoint(root, cursors, kwUs, kwCa, qUs, qCa, localCompetitorsUs, localCompetitorsCa, log, "wave1");
    }

    if (waves.includes("2") && !guard.getStopReason()) {
      const r = await runWave2({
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
      });
      rowsAdded += r.rowsAdded;
      checkpoint(root, cursors, kwUs, kwCa, qUs, qCa, localCompetitorsUs, localCompetitorsCa, log, "wave2");
    }

    if (waves.includes("3") && !guard.getStopReason()) {
      const r = await runWave3({
        apiKey,
        guard,
        dryRun,
        log,
        cursors,
        kwUs,
        kwCa,
        nowIso,
      });
      rowsAdded += r.rowsAdded;
      checkpoint(root, cursors, kwUs, kwCa, qUs, qCa, localCompetitorsUs, localCompetitorsCa, log, "wave3");
    }

    if (waves.includes("4") && !guard.getStopReason()) {
      const r = await runWave4({
        apiKey,
        guard,
        dryRun,
        log,
        cursors,
        qUs,
        qCa,
        nowIso,
      });
      rowsAdded += r.rowsAdded;
      checkpoint(root, cursors, kwUs, kwCa, qUs, qCa, localCompetitorsUs, localCompetitorsCa, log, "wave4");
    }
  } catch (err) {
    const msg = err?.message || String(err);
    if (!String(msg).startsWith("Budget guard stop:")) {
      guard.stop(`error: ${msg.slice(0, 200)}`);
      log(`error: ${msg}`);
    } else {
      log(msg);
    }
  }

  saveKeywordMap(root, "us", kwUs);
  saveKeywordMap(root, "ca", kwCa);
  saveQuestionMap(root, "us", qUs);
  saveQuestionMap(root, "ca", qCa);
  saveCompetitorIndex(root, {
    us: [...localCompetitorsUs],
    ca: [...localCompetitorsCa],
  });
  saveCursorState(root, cursors);
  writeArchiveSchema(root);

  const balanceAfter = dryRun ? balanceBefore : await guard.refreshBalance().catch(() => guard.getBalance());
  const unitsSpent = guard.getRunSpent();
  const uniqueClients = [...new Set(clientsArchived)];
  const manifest = writeManifest(root, {
    lastRunId: runId,
    lastUnitsSpent: unitsSpent,
    clientsArchived: uniqueClients,
  });

  guard.appendLedger({
    runId,
    balanceBefore,
    balanceAfter,
    unitsSpent,
    rowsAdded,
    stopReason: guard.getStopReason(),
    waves,
  });

  assertArchiveSecrets(root);

  const plan = estimateDryPlan(clients);
  log(
    `done unitsSpent=${unitsSpent} rowsAdded=${rowsAdded} stopReason=${guard.getStopReason() || "ok"} keywordsUs=${kwUs.size} keywordsCa=${kwCa.size}`,
  );

  return {
    runId,
    dryRun,
    unitsSpent,
    rowsAdded,
    balanceBefore,
    balanceAfter,
    stopReason: guard.getStopReason(),
    manifest,
    plan,
    clients: clients.length,
  };
}

/**
 * @param {string[]} [waves]
 */
function normalizeWaves(waves) {
  if (!waves || waves.length === 0) return ["1", "2", "3", "4"];
  return waves.map(String);
}

/**
 * Optional Pulse seed enrichment for Semrush project IDs / serviceCountry
 * until the next hub SEO export rewrites profile.json.
 * @returns {Map<string, object>} domain -> seed site
 */
function loadPulseSeedByDomain() {
  /** @type {Map<string, object>} */
  const byDomain = new Map();
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.join(process.cwd(), "src", "components", "integrations", "default-properties-seed.json"),
    path.join(here, "..", "..", "src", "components", "integrations", "default-properties-seed.json"),
  ];
  for (const seedPath of candidates) {
    if (!fs.existsSync(seedPath)) continue;
    try {
      const doc = JSON.parse(fs.readFileSync(seedPath, "utf8"));
      for (const site of doc.sites || []) {
        const d = cleanDomain(site.siteUrl || "");
        if (d) byDomain.set(d, site);
      }
      break;
    } catch {
      // skip
    }
  }
  return byDomain;
}

/**
 * @param {object} profile
 * @param {Map<string, object>} seedByDomain
 */
function enrichProfileFromSeed(profile, seedByDomain) {
  const domain = cleanDomain(profile.domain || profile.siteUrl || "");
  const seed = seedByDomain.get(domain);
  if (!seed) return profile;
  return {
    ...profile,
    domain,
    serviceCountry: profile.serviceCountry || seed.serviceCountry || "",
    serviceCity: profile.serviceCity || seed.serviceCity || "",
    serviceState: profile.serviceState || seed.serviceState || "",
    semrushSiteAuditProjectId:
      profile.semrushSiteAuditProjectId || seed.semrushSiteAuditProjectId || "",
    semrushPositionTrackingProjectId:
      profile.semrushPositionTrackingProjectId || seed.semrushPositionTrackingProjectId || "",
    semrushPositionTrackingCampaignId:
      profile.semrushPositionTrackingCampaignId || seed.semrushPositionTrackingCampaignId || "",
    primaryLocalKeyword: profile.primaryLocalKeyword || seed.primaryLocalKeyword || "",
  };
}

/**
 * @param {string} root
 * @param {string|null|undefined} siteFilter
 */
function loadClientProfiles(root, siteFilter) {
  const clientsDir = path.join(root, "clients");
  if (!fs.existsSync(clientsDir)) return [];
  const seedByDomain = loadPulseSeedByDomain();
  /** @type {Array<object>} */
  const out = [];
  for (const slug of fs.readdirSync(clientsDir)) {
    const profilePath = path.join(clientsDir, slug, "profile.json");
    if (!fs.existsSync(profilePath)) continue;
    try {
      let profile = JSON.parse(fs.readFileSync(profilePath, "utf8"));
      profile.slug = profile.slug || slug;
      profile.domain = cleanDomain(profile.domain || profile.siteUrl || "");
      profile = enrichProfileFromSeed(profile, seedByDomain);
      out.push(profile);
    } catch {
      // skip
    }
  }
  if (!siteFilter) return out;
  const f = siteFilter.toLowerCase();
  return out.filter(
    (p) =>
      String(p.slug).toLowerCase() === f ||
      String(p.domain).toLowerCase() === f ||
      String(p.name || "").toLowerCase() === f ||
      String(p.id || "") === f,
  );
}

function checkpoint(root, cursors, kwUs, kwCa, qUs, qCa, usSet, caSet, log, label) {
  saveKeywordMap(root, "us", kwUs);
  saveKeywordMap(root, "ca", kwCa);
  saveQuestionMap(root, "us", qUs);
  saveQuestionMap(root, "ca", qCa);
  saveCompetitorIndex(root, { us: [...usSet], ca: [...caSet] });
  saveCursorState(root, cursors);
  log(`  checkpoint ${label}`);
}

/**
 * Rough unit projection for dry-run reporting.
 * @param {Array<object>} clients
 */
export function estimateDryPlan(clients) {
  const blindsClients = clients.filter((c) => isBlindsClientSlug(c.slug));
  const wave1 =
    clients.length * estimateUnits("domain_organic", CLIENT_ORGANIC_LIMIT) +
    blindsClients.length * estimateUnits("domain_organic_organic", COMPETITORS_PER_CLIENT) +
    clients.filter((c) => c.semrushPositionTrackingProjectId).length *
      estimateUnits("tracking_position_organic", 200, 200);

  const competitorCount =
    NATIONAL_COMPETITORS.us.length +
    NATIONAL_COMPETITORS.ca.length +
    Math.min(blindsClients.length * 10, 80);
  const wave2 = competitorCount * WAVE2_PAGES_PER_DOMAIN * estimateUnits("domain_organic", PAGE_SIZE);
  const wave3 = 2 * SEEDS_PER_DB_PER_RUN * estimateUnits("phrase_fullsearch", PAGE_SIZE);
  const wave4 = 2 * QUESTION_SEEDS_PER_DB * estimateUnits("phrase_questions", 200);

  return {
    wave1,
    wave2,
    wave3,
    wave4,
    total: wave1 + wave2 + wave3 + wave4,
    clients: clients.length,
    blindsClients: blindsClients.length,
  };
}

/**
 * Secret-scan key archive files after write.
 * @param {string} root
 */
function assertArchiveSecrets(root) {
  /** @type {Map<string, string>} */
  const files = new Map();
  const walk = (dir, relBase) => {
    if (!fs.existsSync(dir)) return;
    for (const name of fs.readdirSync(dir)) {
      const abs = path.join(dir, name);
      const rel = `${relBase}/${name}`.replace(/\\/g, "/");
      const st = fs.statSync(abs);
      if (st.isDirectory()) {
        if (name === ".git") continue;
        walk(abs, rel);
        continue;
      }
      if (!/\.(json|jsonl|md|yml|yaml)$/i.test(name)) continue;
      if (st.size > 8 * 1024 * 1024) continue;
      files.set(rel.replace(/^\//, ""), fs.readFileSync(abs, "utf8"));
    }
  };
  walk(path.join(root, "semrush"), "semrush");
  walk(path.join(root, "schemas"), "schemas");
  const clientsDir = path.join(root, "clients");
  if (fs.existsSync(clientsDir)) {
    for (const slug of fs.readdirSync(clientsDir)) {
      walk(path.join(clientsDir, slug, "semrush"), `clients/${slug}/semrush`);
    }
  }
  assertNoSecretsInFiles(files);
}
