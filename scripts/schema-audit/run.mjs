#!/usr/bin/env node
/**
 * Mass Schema Audit & Implementation runner across all 19 Neo Pulse clients.
 *
 * Usage:
 *   node scripts/schema-audit/run.mjs --mode=audit
 *   node scripts/schema-audit/run.mjs --mode=dry-run --host=blindmagic.com
 *   node scripts/schema-audit/run.mjs --mode=apply
 *   node scripts/schema-audit/run.mjs --mode=apply --resume --skip-task
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_MODEL,
  loadAllClients,
  loadOpenRouterKey,
  readCheckpoint,
  ROOT,
  writeCheckpoint,
} from "./lib-env.mjs";
import { crawlSite, mapWithConcurrency } from "./crawl-site.mjs";
import { auditSiteWithOpenRouter } from "./openrouter-audit.mjs";
import { applySiteFixes } from "./apply-fixes.mjs";
import { createSchemaAuditPulseTask } from "./pulse-task.mjs";

function parseArgs(argv) {
  let mode = "audit";
  let hostFilter = "";
  let concurrency = 6;
  let siteConcurrency = 2;
  let resume = false;
  let skipTask = false;
  let model = DEFAULT_MODEL;

  for (const arg of argv) {
    if (arg.startsWith("--mode=")) mode = arg.slice("--mode=".length).trim();
    else if (arg.startsWith("--host=")) hostFilter = arg.slice("--host=".length).trim();
    else if (arg.startsWith("--concurrency=")) concurrency = Math.max(1, Number(arg.slice("--concurrency=".length)) || 6);
    else if (arg.startsWith("--site-concurrency=")) siteConcurrency = Math.max(1, Number(arg.slice("--site-concurrency=".length)) || 2);
    else if (arg.startsWith("--model=")) model = arg.slice("--model=".length).trim();
    else if (arg === "--resume") resume = true;
    else if (arg === "--skip-task") skipTask = true;
  }
  if (!["audit", "dry-run", "apply"].includes(mode)) {
    throw new Error(`Invalid --mode="${mode}". Must be audit, dry-run, or apply.`);
  }
  return { mode, hostFilter, concurrency, siteConcurrency, resume, skipTask, model };
}

function csvCell(v) {
  const s = String(v ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function buildCsv(siteReports) {
  const header = [
    "client_name",
    "host",
    "site_grade",
    "url",
    "sitemap_kind",
    "status",
    "detected_types",
    "expected_types",
    "issues",
    "actions_planned",
    "actions_applied",
    "apply_status",
  ];
  const rows = [header.join(",")];

  for (const r of siteReports) {
    const appliedByUrl = new Map();
    for (const a of r.applied?.pageResults || []) {
      const list = appliedByUrl.get(a.url) || [];
      list.push(a);
      appliedByUrl.set(a.url, list);
    }
    for (const p of r.audit?.pageResults || []) {
      const appliedList = appliedByUrl.get(p.url) || [];
      const okCount = appliedList.filter((x) => x.ok).length;
      const errList = appliedList.filter((x) => !x.ok).map((x) => x.error);
      rows.push(
        [
          r.site.name,
          r.site.host,
          r.audit?.siteAudit?.site_grade || "",
          p.url,
          p.sitemapKind,
          p.status,
          (p.detectedTypes || []).join(" | "),
          (p.expected_types || []).join(" | "),
          (p.issues || []).join(" ; "),
          (p.actions || []).map((a) => a.operation).join(" | "),
          okCount,
          r.applied?.skippedReason || (errList.length ? `ERR: ${errList.join("; ")}` : okCount > 0 ? "applied" : "none"),
        ]
          .map(csvCell)
          .join(","),
      );
    }
  }
  return rows.join("\n");
}

async function processClient(site, opts, apiKey) {
  const existing = opts.resume ? readCheckpoint(site.host) : null;
  console.log(`[start] ${site.name} (${site.host})`);

  let crawl = existing?.crawl || null;
  if (!crawl) {
    crawl = await crawlSite(site, { concurrency: opts.concurrency });
    writeCheckpoint(site.host, { site: { id: site.id, name: site.name, host: site.host, siteUrl: site.siteUrl }, crawl });
  }
  console.log(`  [crawled] ${site.host}: ${crawl.urlCount} URLs, mcp=${crawl.mcpState.available}, outputActive=${crawl.mcpState.outputActive ?? false}`);

  let audit = existing?.audit || null;
  if (!audit) {
    audit = await auditSiteWithOpenRouter(site, crawl, { apiKey, model: opts.model });
    writeCheckpoint(site.host, { site: { id: site.id, name: site.name, host: site.host, siteUrl: site.siteUrl }, crawl, audit });
  }
  const issuePages = audit.pageResults.filter((p) => p.status !== "ok").length;
  console.log(`  [audited] ${site.host}: grade=${audit.siteAudit.site_grade}, issues=${issuePages}/${audit.pageResults.length}, siteActions=${audit.siteAudit.site_actions.length}`);

  const applied = await applySiteFixes(site, crawl, audit, { mode: opts.mode });
  const report = {
    site: { id: site.id, name: site.name, host: site.host, siteUrl: site.siteUrl },
    crawlSummary: { urlCount: crawl.urlCount, mcpAvailable: crawl.mcpState.available, outputActive: crawl.mcpState.outputActive ?? false, mcpReason: crawl.mcpState.reason || null },
    audit,
    applied,
  };
  writeCheckpoint(site.host, { ...report, crawl });
  console.log(
    `  [done] ${site.host}: mode=${opts.mode}, siteApplied=${applied.siteResults.filter((x) => x.ok).length}, pageApplied=${applied.pageResults.filter((x) => x.ok).length}${applied.skippedReason ? `, skipped=${applied.skippedReason}` : ""}`,
  );
  return report;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const apiKey = loadOpenRouterKey();
  const clients = loadAllClients({ hostFilter: opts.hostFilter });
  if (clients.length === 0) {
    throw new Error(`No clients matched host filter "${opts.hostFilter}"`);
  }

  console.log(`Mass Schema Audit starting: mode=${opts.mode}, clients=${clients.length}, model=${opts.model}`);
  const siteReports = await mapWithConcurrency(clients, opts.siteConcurrency, async (site) => {
    try {
      return await processClient(site, opts, apiKey);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`  [ERROR] ${site.host}: ${msg}`);
      return {
        site: { id: site.id, name: site.name, host: site.host, siteUrl: site.siteUrl },
        error: msg,
        audit: { siteAudit: { site_grade: "ERR", summary: msg, site_issues: [msg], site_actions: [] }, pageResults: [] },
        applied: { mode: opts.mode, skippedReason: msg, siteResults: [], pageResults: [], verifications: [] },
      };
    }
  });

  const today = new Date().toISOString().slice(0, 10);
  const exportsDir = join(ROOT, "exports");
  const testOutDir = join(ROOT, "test-output");
  mkdirSync(exportsDir, { recursive: true });
  mkdirSync(testOutDir, { recursive: true });

  const csvPath = join(exportsDir, `mass-schema-audit-${today}.csv`);
  const jsonPath = join(testOutDir, `mass-schema-audit-${today}.json`);
  writeFileSync(csvPath, buildCsv(siteReports), "utf8");
  writeFileSync(jsonPath, JSON.stringify({ generatedAt: new Date().toISOString(), mode: opts.mode, model: opts.model, siteReports }, null, 2), "utf8");

  const summary = {
    totalSites: siteReports.length,
    totalPages: siteReports.reduce((n, r) => n + (r.audit?.pageResults?.length || 0), 0),
    pagesWithIssues: siteReports.reduce((n, r) => n + (r.audit?.pageResults?.filter((p) => p.status !== "ok").length || 0), 0),
    siteFixesApplied: siteReports.reduce((n, r) => n + (r.applied?.siteResults?.filter((x) => x.ok).length || 0), 0),
    pageFixesApplied: siteReports.reduce((n, r) => n + (r.applied?.pageResults?.filter((x) => x.ok).length || 0), 0),
    verificationsTotal: siteReports.reduce((n, r) => n + (r.applied?.verifications?.length || 0), 0),
    verificationsPassed: siteReports.reduce((n, r) => n + (r.applied?.verifications?.filter((x) => x.validJsonLd).length || 0), 0),
    manualReviewSites: siteReports.filter((r) => Boolean(r.applied?.skippedReason)).length,
  };

  console.log("\n=== SUMMARY ===");
  console.log(JSON.stringify({ ...summary, csvPath, jsonPath }, null, 2));

  if (!opts.skipTask) {
    const siteSummaries = siteReports.map((r) => ({
      siteId: r.site.id,
      name: r.site.name,
      host: r.site.host,
      grade: r.audit?.siteAudit?.site_grade || "ERR",
      pageCount: r.audit?.pageResults?.length || 0,
      fixesApplied:
        (r.applied?.siteResults?.filter((x) => x.ok).length || 0) +
        (r.applied?.pageResults?.filter((x) => x.ok).length || 0),
      skippedReason: r.applied?.skippedReason || null,
    }));
    const taskInfo = await createSchemaAuditPulseTask({ summary, siteSummaries, csvPath });
    console.log("Pulse Task created:", JSON.stringify(taskInfo));
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack || err.message : err);
  process.exit(1);
});
