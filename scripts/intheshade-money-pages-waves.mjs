#!/usr/bin/env node
/**
 * Execute Wave 1 (titles/meta), Wave 2 (JSON-LD schema), and Wave 3 (contextual
 * internal links — NO body copy rewrites) on In the Shade money pages via Neo MCP,
 * then verify live HTML.
 *
 * Usage: node scripts/intheshade-money-pages-waves.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { callNeoMcp, loadAllClients, ROOT } from "./schema-audit/lib-env.mjs";

const HOST_ARG = process.argv.find((a) => a.startsWith("--host="))?.slice(7) || "intheshadeflorida.com";
const SITE_HOST = HOST_ARG.replace(/^https?:\/\//, "").replace(/\/.*$/, "").toLowerCase();
const SLUG = SITE_HOST.split(".")[0];

async function runPhp(site, code) {
  const res = await callNeoMcp(site, "neo-mcp/php", "run", { code });
  const raw = res?.output ?? res?.stdout ?? (typeof res === "string" ? res : JSON.stringify(res));
  return JSON.parse(raw.trim());
}

function buildSchemaObject(site, item) {
  const base = {
    "@context": "https://schema.org",
    "@type": item.schemaType,
    name: item.name,
    description: item.description,
    url: item.url,
  };
  if (item.schemaType === "Product") {
    base.seller = { "@type": "HomeGoodsStore", name: site.name, url: site.siteUrl };
  } else if (item.schemaType === "Service") {
    base.provider = { "@type": "HomeGoodsStore", name: site.name, url: site.siteUrl };
  }
  return base;
}

async function verifyUrl(url, checks) {
  try {
    const res = await fetch(url, { headers: { "User-Agent": "NeoPulse-MoneyPages-Verify/1.0" }, signal: AbortSignal.timeout(20_000) });
    const html = await res.text();
    return {
      url,
      status: res.status,
      hasTitle: checks.title ? html.toLowerCase().includes(checks.title.slice(0, 28).toLowerCase()) : undefined,
      hasSchemaType: checks.schemaType ? html.includes(`"${checks.schemaType}"`) : undefined,
      hasTargetLink: checks.targetUrl ? html.includes(checks.targetUrl) : undefined,
    };
  } catch (err) {
    return { url, error: err instanceof Error ? err.message : String(err) };
  }
}

async function main() {
  const site = loadAllClients().find((c) => c.host === SITE_HOST);
  if (!site) throw new Error(`Site ${SITE_HOST} not found`);

  const auditPath = join(ROOT, "test-output", `${SLUG}-money-pages-aiseo-2026-12-09.json`);
  const { audit } = JSON.parse(readFileSync(auditPath, "utf8"));

  // Wave 1: Meta refreshes (titles & descriptions only)
  const metaUpdates = audit.wave1?.metaRefreshes || [];
  const metaB64 = Buffer.from(JSON.stringify(metaUpdates), "utf8").toString("base64");
  const wave1Res = await runPhp(
    site,
    `
$items = json_decode(base64_decode('${metaB64}'), true);
$out = array();
foreach ($items as $it) {
  $id = (int)$it['postId'];
  if (!get_post($id)) { $out[] = array('postId' => $id, 'status' => 'missing'); continue; }
  if (!empty($it['newTitle'])) update_post_meta($id, 'rank_math_title', (string)$it['newTitle']);
  if (!empty($it['newDescription'])) update_post_meta($id, 'rank_math_description', (string)$it['newDescription']);
  $out[] = array('postId' => $id, 'url' => get_permalink($id), 'status' => 'updated');
}
echo wp_json_encode($out);
`,
  );
  console.log(`Wave 1 applied: ${wave1Res.filter((r) => r.status === "updated").length}/${metaUpdates.length} meta refreshes`);

  // Wave 2: Schema additions via neo_pulse_seo_schema_<Type>
  const schemaUpdates = (audit.wave2?.schemaAdditions || []).map((s) => ({
    postId: s.postId,
    schemaType: s.schemaType,
    url: s.url,
    jsonLd: buildSchemaObject(site, s),
  }));
  const schemaB64 = Buffer.from(JSON.stringify(schemaUpdates), "utf8").toString("base64");
  const wave2Res = await runPhp(
    site,
    `
$items = json_decode(base64_decode('${schemaB64}'), true);
$out = array();
foreach ($items as $it) {
  $id = (int)$it['postId'];
  if (!get_post($id)) { $out[] = array('postId' => $id, 'status' => 'missing'); continue; }
  $key = 'rank_math_schema_' . preg_replace('/[^A-Za-z0-9_]/', '', (string)$it['schemaType']);
  $payload = $it['jsonLd'];
  $payload['metadata'] = array('title' => (string)$it['schemaType'], 'type' => 'template', 'isPrimary' => false);
  update_post_meta($id, $key, wp_slash($payload));
  $out[] = array('postId' => $id, 'url' => get_permalink($id), 'schemaKey' => $key, 'status' => 'updated');
}
echo wp_json_encode($out);
`,
  );
  console.log(`Wave 2 applied: ${wave2Res.filter((r) => r.status === "updated").length}/${schemaUpdates.length} schema additions`);

  // Wave 3: Contextual internal links (append-only, never rewrite main body copy or Elementor)
  const linkUpdates = audit.wave3?.internalLinks || [];
  const linkB64 = Buffer.from(JSON.stringify(linkUpdates), "utf8").toString("base64");
  const wave3Res = await runPhp(
    site,
    `
$items = json_decode(base64_decode('${linkB64}'), true);
$out = array();
foreach ($items as $it) {
  $id = (int)$it['sourcePostId'];
  $p = get_post($id);
  if (!$p) { $out[] = array('postId' => $id, 'status' => 'missing'); continue; }
  $target = esc_url_raw((string)$it['targetUrl']);
  $anchor = esc_html((string)$it['anchorText']);
  $snippet = "\\n<p>Explore more or get started with <a href=\\"" . esc_url($target) . "\\">" . $anchor . "</a> at " . esc_html(get_bloginfo('name')) . ".</p>";
  if ($p->post_type === 'hunter-douglas') {
    $et = (string)get_post_meta($id, 'extra_text', true);
    if (stripos($et, $target) !== false) { $out[] = array('postId' => $id, 'status' => 'already_linked'); continue; }
    update_post_meta($id, 'extra_text', $et . $snippet);
    $out[] = array('postId' => $id, 'url' => get_permalink($id), 'field' => 'extra_text', 'status' => 'linked');
  } else {
    $has_el = !empty(get_post_meta($id, '_elementor_data', true));
    if ($has_el) { $out[] = array('postId' => $id, 'url' => get_permalink($id), 'status' => 'skipped_elementor_safe'); continue; }
    $body = (string)$p->post_content;
    if (stripos($body, $target) !== false) { $out[] = array('postId' => $id, 'status' => 'already_linked'); continue; }
    wp_update_post(array('ID' => $id, 'post_content' => $body . $snippet));
    $out[] = array('postId' => $id, 'url' => get_permalink($id), 'field' => 'post_content', 'status' => 'linked');
  }
}
if (function_exists('wp_cache_flush')) wp_cache_flush();
echo wp_json_encode($out);
`,
  );
  console.log(`Wave 3 applied: ${wave3Res.filter((r) => r.status === "linked").length} linked, ${wave3Res.filter((r) => r.status === "already_linked").length} already linked, ${wave3Res.filter((r) => r.status === "skipped_elementor_safe").length} Elementor-safe skipped`);

  // Live HTML spot-check verification
  const checks = [];
  for (const m of metaUpdates.slice(0, 6)) {
    checks.push(await verifyUrl(m.url, { title: m.newTitle }));
  }
  for (const s of schemaUpdates.slice(0, 6)) {
    checks.push(await verifyUrl(s.url, { schemaType: s.schemaType }));
  }
  for (const l of wave3Res.filter((r) => r.status === "linked").slice(0, 4)) {
    const orig = linkUpdates.find((x) => x.sourcePostId === l.postId);
    checks.push(await verifyUrl(l.url, { targetUrl: orig?.targetUrl }));
  }

  const outPath = join(ROOT, "test-output", `${SLUG}-money-pages-waves-2026-12-09.json`);
  writeFileSync(outPath, JSON.stringify({ wave1Res, wave2Res, wave3Res, liveVerification: checks }, null, 2), "utf8");
  console.log(`Verification saved: ${outPath}`);
  console.log(`Live checks passed (HTTP 200): ${checks.filter((c) => c.status === 200).length}/${checks.length}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
