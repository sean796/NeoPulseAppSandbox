/**
 * Apply validated site-level and page-level schema fixes via Neo MCP (`neo-pulse_write`
 * and `neo_pulse_seo_schema_<Type>` post meta) and verify live output.
 */
import { callNeoMcp } from "./lib-env.mjs";
import { extractJsonLdFromHtml, collectSchemaTypes } from "./crawl-site.mjs";

async function setCustomSchemaMeta(site, { url, schema_type, schema }, dryRun) {
  const b64 = Buffer.from(JSON.stringify({ url, schema_type, schema, dry_run: dryRun }), "utf8").toString("base64");
  const code = `
$in = json_decode(base64_decode('${b64}'), true);
$post_id = url_to_postid($in['url']);
if (!$post_id) { return array('ok' => false, 'error' => 'Could not resolve post_id for URL'); }
$meta_key = 'rank_math_schema_' . preg_replace('/[^A-Za-z0-9_]/', '', $in['schema_type']);
$before = get_post_meta($post_id, $meta_key, true);
$payload = $in['schema'];
$payload['metadata'] = array('title' => $in['schema_type'], 'type' => 'template', 'isPrimary' => false);
if (!empty($in['dry_run'])) {
  return array('ok' => true, 'dry_run' => true, 'post_id' => $post_id, 'meta_key' => $meta_key, 'would_change' => $before !== $payload);
}
update_post_meta($post_id, $meta_key, $payload);
if (class_exists('Neo_Pulse_Wp_Cache_Flush')) { Neo_Pulse_Wp_Cache_Flush::purge_html_caches(); }
return array('ok' => true, 'post_id' => $post_id, 'meta_key' => $meta_key);
`;
  return callNeoMcp(site, "neo-mcp_php", "run", { code });
}

async function verifyUrlLive(site, url, mcpAvailable) {
  let previewTypes = [];
  if (mcpAvailable && !site.noNeoMcp) {
    try {
      const preview = await callNeoMcp(site, "neo-pulse_read", "preview-output", { url });
      const graph = Array.isArray(preview?.schema) ? preview.schema : [];
      previewTypes = collectSchemaTypes([{ valid: true, data: { "@graph": graph } }]);
    } catch {
      // Keep previewTypes empty and rely on live fetch
    }
  }
  try {
    const bust = `${url}${url.includes("?") ? "&" : "?"}_np_schema_verify=${Date.now()}`;
    const res = await fetch(bust, {
      redirect: "follow",
      headers: { "Cache-Control": "no-cache" },
      signal: AbortSignal.timeout(20_000),
    });
    const html = await res.text();
    const blocks = extractJsonLdFromHtml(html);
    const liveTypes = collectSchemaTypes(blocks);
    const invalidCount = blocks.filter((b) => !b.valid).length;
    return {
      url,
      httpStatus: res.status,
      validJsonLd: blocks.length > 0 && invalidCount === 0,
      invalidCount,
      liveTypes,
      previewTypes,
    };
  } catch (err) {
    return {
      url,
      httpStatus: 0,
      validJsonLd: false,
      error: err instanceof Error ? err.message : String(err),
      liveTypes: [],
      previewTypes,
    };
  }
}

export async function applySiteFixes(site, crawlData, auditData, { mode = "dry-run" } = {}) {
  const dryRun = mode !== "apply";
  const applied = {
    mode,
    appliedAt: new Date().toISOString(),
    skippedReason: null,
    siteResults: [],
    pageResults: [],
    verifications: [],
  };

  if (mode === "audit") {
    applied.skippedReason = "audit_only_mode";
    return applied;
  }

  if (site.noNeoMcp) {
    applied.skippedReason = "neo_mcp_forbidden_by_policy";
    return applied;
  }

  if (!crawlData.mcpState?.available) {
    applied.skippedReason = `neo_mcp_unavailable: ${crawlData.mcpState?.reason || "unknown"}`;
    return applied;
  }

  if (!crawlData.mcpState?.outputActive) {
    applied.skippedReason = "neo_pulse_seo_output_inactive_third_party_plugin_active";
    return applied;
  }

  for (const act of auditData.siteAudit?.site_actions || []) {
    try {
      const res = await callNeoMcp(site, "neo-pulse_write", act.operation, {
        ...act.arguments,
        dry_run: dryRun,
      });
      applied.siteResults.push({
        operation: act.operation,
        reason: act.reason,
        ok: true,
        historyId: res?.history_id ?? null,
        wouldChange: res?.would_change ?? null,
      });
    } catch (err) {
      applied.siteResults.push({
        operation: act.operation,
        reason: act.reason,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const modifiedUrls = new Set();

  for (const page of auditData.pageResults || []) {
    for (const act of page.actions || []) {
      try {
        let res;
        if (act.operation === "set-custom-schema-meta") {
          res = await setCustomSchemaMeta(site, act.arguments, dryRun);
        } else {
          res = await callNeoMcp(site, "neo-pulse_write", act.operation, {
            ...act.arguments,
            dry_run: dryRun,
          });
        }
        applied.pageResults.push({
          url: page.url,
          operation: act.operation,
          reason: act.reason,
          ok: Boolean(res?.ok !== false),
          historyId: res?.history_id ?? null,
          wouldChange: res?.would_change ?? null,
          error: res?.ok === false ? res.error || "write failed" : null,
        });
        if (!dryRun && res?.ok !== false) modifiedUrls.add(page.url);
      } catch (err) {
        applied.pageResults.push({
          url: page.url,
          operation: act.operation,
          reason: act.reason,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  }

  if (!dryRun && modifiedUrls.size > 0) {
    const sampleUrls = [...modifiedUrls].slice(0, 25);
    for (const url of sampleUrls) {
      applied.verifications.push(await verifyUrlLive(site, url, true));
    }
  }

  return applied;
}
