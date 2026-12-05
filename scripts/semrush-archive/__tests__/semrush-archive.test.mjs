import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  createBudgetGuard,
  monthKey,
  monthSpentFromLedger,
} from "../budget-guard.mjs";
import {
  cleanDomain,
  databaseFromProfile,
  isBlindsClientSlug,
  isMarketplaceDomain,
  rotateSeeds,
} from "../blinds-seeds.mjs";
import {
  buildRankedDoc,
  estimateUnits,
  normalizeCompetitorRow,
  normalizeKeywordRow,
  paginationParams,
  parseSemrushCsv,
  parseTrackingReport,
  withDisplayOffset,
} from "../semrush-api.mjs";
import {
  cursorKey,
  filterByMinVolume,
  getCursor,
  mergeKeywordRows,
  setCursor,
  writeArchiveSchema,
  writeManifest,
} from "../merge-store.mjs";
import { estimateDryPlan } from "../run-harvest.mjs";
import { assertNoSecretsInFiles } from "../../seo-data-export/transform.mjs";

/** @type {string[]} */
const tmpDirs = [];

afterEach(() => {
  for (const d of tmpDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

function tmpRoot() {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "semrush-archive-"));
  tmpDirs.push(d);
  return d;
}

describe("databaseFromProfile", () => {
  it("uses Canada from locations for Blind Magic .com", () => {
    expect(
      databaseFromProfile({
        siteUrl: "https://blindmagic.com/",
        domain: "blindmagic.com",
        locations: [{ country: "Canada", isDefault: true }],
      }),
    ).toBe("ca");
  });

  it("uses Canada from serviceCountry for Advance Blinds", () => {
    expect(
      databaseFromProfile({
        domain: "advanceblindsanddrapery.com",
        serviceCountry: "Canada",
      }),
    ).toBe("ca");
  });

  it("uses Canada for Night & Day Decor Toronto", () => {
    expect(
      databaseFromProfile({
        domain: "nightanddaydecor.com",
        locations: [{ country: "Canada", city: "Toronto", isDefault: true }],
      }),
    ).toBe("ca");
  });

  it("uses us for Superior Blinds Arizona", () => {
    expect(
      databaseFromProfile({
        domain: "superiorblinds.com",
        locations: [{ country: "United States", isDefault: true }],
      }),
    ).toBe("us");
  });

  it("falls back to .ca TLD", () => {
    expect(databaseFromProfile({ siteUrl: "https://blindswest.ca" })).toBe("ca");
  });
});

describe("blinds helpers", () => {
  it("detects blinds client slugs", () => {
    expect(isBlindsClientSlug("blind-magic")).toBe(true);
    expect(isBlindsClientSlug("kwb")).toBe(false);
  });

  it("denylists marketplaces", () => {
    expect(isMarketplaceDomain("www.amazon.com")).toBe(true);
    expect(isMarketplaceDomain("blinds.com")).toBe(false);
  });

  it("rotates seeds", () => {
    const seeds = ["a", "b", "c", "d"];
    expect(rotateSeeds(seeds, 0, 2)).toEqual(["a", "b"]);
    expect(rotateSeeds(seeds, 3, 2)).toEqual(["d", "a"]);
  });

  it("cleans domains", () => {
    expect(cleanDomain("https://www.BlindMagic.com/path")).toBe("blindmagic.com");
  });
});

describe("budget guard", () => {
  it("blocks spend over monthly cap", async () => {
    const root = tmpRoot();
    const guard = createBudgetGuard({
      apiKey: "x",
      root,
      monthlyCap: 1000,
      reserveFloor: 200,
      dryRun: true,
      fetchBalance: async () => 5000,
    });
    await guard.refreshBalance();
    guard.recordSpend(900);
    const check = guard.canAfford(200);
    expect(check.ok).toBe(false);
    expect(check.reason).toMatch(/monthly_cap/);
  });

  it("blocks spend that would breach reserve floor", async () => {
    const root = tmpRoot();
    const guard = createBudgetGuard({
      apiKey: "x",
      root,
      monthlyCap: 500000,
      reserveFloor: 200000,
      dryRun: false,
      fetchBalance: async () => 205000,
    });
    await guard.refreshBalance();
    const check = guard.canAfford(10000);
    expect(check.ok).toBe(false);
    expect(check.reason).toMatch(/reserve_floor/);
  });

  it("sums month spend from ledger", () => {
    const month = monthKey();
    expect(
      monthSpentFromLedger(
        [
          { month, unitsSpent: 100 },
          { month, unitsSpent: 50 },
          { month: "1999-01", unitsSpent: 999 },
        ],
        month,
      ),
    ).toBe(150);
  });

  it("assertAfford throws and sets stopReason", async () => {
    const root = tmpRoot();
    const guard = createBudgetGuard({
      apiKey: "x",
      root,
      monthlyCap: 10,
      reserveFloor: 0,
      dryRun: true,
    });
    await guard.refreshBalance();
    expect(() => guard.assertAfford(100)).toThrow(/Budget guard stop/);
    expect(guard.getStopReason()).toMatch(/monthly_cap/);
  });
});

describe("csv + normalize", () => {
  it("parses semicolon CSV", () => {
    const csv = "Ph;Nq;Cp;Kd\nblinds near me;1200;1.5;42\nroller shades;800;2.1;35\n";
    const rows = parseSemrushCsv(csv);
    expect(rows).toHaveLength(2);
    expect(rows[0].Ph).toBe("blinds near me");
    expect(rows[0].Nq).toBe("1200");
  });

  it("normalizes keyword rows", () => {
    const row = normalizeKeywordRow(
      { Ph: "Blinds", Nq: "100", Cp: "1.2", Kd: "40", In: "0", Td: "0,1,2,3,4,5,6,7,8,9,10,11", Fk: "0", Ur: "https://x.com" },
      { database: "us", source: "test", domain: "x.com" },
    );
    expect(row.keywordKey).toBe("blinds");
    expect(row.volume).toBe(100);
    expect(row.kd).toBe(40);
    expect(row.url).toBe("https://x.com");
  });

  it("maps Semrush display headers back to column codes", () => {
    const csv =
      "Keyword;Position;Previous Position;Search Volume;Url;Traffic (%);Keyword Difficulty;Keyword Intents\n" +
      "blinds edmonton;3;5;880;https://x.com/;12.5;41;0,3\n";
    const row = normalizeKeywordRow(parseSemrushCsv(csv)[0], { database: "ca", source: "t", domain: "x.com" });
    expect(row.position).toBe(3);
    expect(row.previousPosition).toBe(5);
    expect(row.volume).toBe(880);
    expect(row.traffic).toBe(12.5);
    expect(row.intent).toBe("0,3");
  });

  it("builds the Ranked doc with top 20 positions by traffic share", () => {
    const organicRows = Array.from({ length: 25 }, (_, i) => ({
      keyword: `kw ${i}`,
      position: i + 1,
      previousPosition: null,
      volume: 100,
      url: "https://x.com/",
      traffic: i,
      kd: 30,
      intent: i === 24 ? "1" : "",
    }));
    const doc = buildRankedDoc({
      domain: "x.com",
      database: "us",
      rankCsv: "Domain;Rank;Organic Keywords;Organic Traffic;Organic Cost\nx.com;1;340;200;150\n",
      historyCsv:
        "Rank;Organic Keywords;Organic Traffic;Organic Cost;Date\n1;340;200;150;20261115\n1;300;180;120;20261015\n",
      organicRows,
      nowIso: "2026-12-05T00:00:00Z",
    });
    expect(doc.metrics).toEqual({ organicKeywords: 340, organicTraffic: 200, trafficCost: 150 });
    expect(doc.history.map((h) => h.date)).toEqual(["2026-10-15", "2026-11-15"]);
    expect(doc.positions).toHaveLength(20);
    expect(doc.positions[0]).toMatchObject({ keyword: "kw 24", traffic: 48, intents: ["informational"] });
    expect(doc.positions[1].intents).toEqual([]);
  });

  it("normalizes competitor rows", () => {
    const row = normalizeCompetitorRow({ Dn: "www.Blinds.com", Np: "50", Or: "1000" });
    expect(row.domain).toBe("blinds.com");
    expect(row.commonKeywords).toBe(50);
  });

  it("estimates units", () => {
    expect(estimateUnits("domain_organic", 500)).toBe(5000);
    expect(estimateUnits("phrase_fullsearch", 100)).toBe(2000);
    expect(estimateUnits("phrase_questions", 50)).toBe(2000);
    expect(estimateUnits("tracking_position_organic", 10, 25)).toBe(2500);
  });

  it("maps Semrush pagination as end-index + optional offset", () => {
    expect(paginationParams(0, 500)).toEqual({ display_limit: 500 });
    expect(paginationParams(500, 500)).toEqual({ display_limit: 1000, display_offset: 500 });
    expect(withDisplayOffset({ display_limit: 500, display_offset: 0, type: "domain_organic" })).toEqual({
      display_limit: 500,
      type: "domain_organic",
    });
  });

  it("parses Position Tracking JSON envelope", () => {
    const rows = parseTrackingReport(
      JSON.stringify({
        total: 1,
        data: { "0": { Ph: "blinds edmonton", Nq: "30", Cp: "3.09", In: { "0": "c" } } },
      }),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].Ph).toBe("blinds edmonton");
    expect(rows[0].In).toBe("c");
  });
});

describe("merge store", () => {
  it("merges and dedupes keyword rows", () => {
    const map = new Map();
    const now = "2026-12-02T00:00:00.000Z";
    const added1 = mergeKeywordRows(
      map,
      [
        { keyword: "blinds", keywordKey: "blinds", database: "us", volume: 100, source: "a" },
        { keyword: "Blinds", keywordKey: "blinds", database: "us", volume: 200, kd: 40, source: "b", url: "https://a" },
      ],
      now,
    );
    expect(added1).toBe(1);
    expect(map.get("blinds").volume).toBe(200);
    expect(map.get("blinds").kd).toBe(40);
    expect(map.get("blinds").sources).toEqual(["a", "b"]);
  });

  it("filters by min volume", () => {
    expect(
      filterByMinVolume(
        [
          { keywordKey: "a", volume: 5 },
          { keywordKey: "b", volume: 10 },
          { keywordKey: "c", volume: null },
        ],
        10,
      ),
    ).toHaveLength(2);
  });

  it("cursor get/set", () => {
    /** @type {Record<string, object>} */
    const cursors = {};
    const key = cursorKey("2", "us", "blinds.com");
    expect(getCursor(cursors, key).nextOffset).toBe(0);
    setCursor(cursors, key, { nextOffset: 500, exhausted: false });
    expect(getCursor(cursors, key).nextOffset).toBe(500);
  });

  it("writes manifest and schema", () => {
    const root = tmpRoot();
    fs.mkdirSync(path.join(root, "semrush", "keywords"), { recursive: true });
    fs.writeFileSync(path.join(root, "semrush", "keywords", "us.jsonl"), '{"keywordKey":"blinds"}\n');
    const manifest = writeManifest(root, { lastRunId: "r1", lastUnitsSpent: 10, clientsArchived: ["blind-magic"] });
    expect(manifest.totals.keywordsUs).toBe(1);
    writeArchiveSchema(root);
    expect(fs.existsSync(path.join(root, "schemas", "semrush-archive-v1.schema.json"))).toBe(true);
  });
});

describe("secret guard", () => {
  it("flags semrtkn- prefixes", () => {
    expect(() =>
      assertNoSecretsInFiles(new Map([["bad.json", '{"token":"semrtkn-abc"}']])),
    ).toThrow(/semrtkn-/);
  });

  it("flags SEMRUSH_API_KEY key names", () => {
    expect(() =>
      assertNoSecretsInFiles(new Map([["bad.json", '{"SEMRUSH_API_KEY":"abc"}']])),
    ).toThrow(/SEMRUSH_API_KEY/);
  });
});

describe("estimateDryPlan", () => {
  it("returns positive wave totals", () => {
    const plan = estimateDryPlan([
      {
        slug: "blind-magic",
        domain: "blindmagic.com",
        semrushPositionTrackingProjectId: "25751625",
      },
      { slug: "kwb", domain: "kwbllp.com" },
    ]);
    expect(plan.clients).toBe(2);
    expect(plan.blindsClients).toBe(1);
    expect(plan.total).toBeGreaterThan(plan.wave1);
  });
});
