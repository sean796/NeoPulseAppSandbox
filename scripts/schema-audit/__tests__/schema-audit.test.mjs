import test from "node:test";
import assert from "node:assert/strict";
import { applyClientPolicies, callNeoMcp, loadAllClients } from "../lib-env.mjs";
import { collectSchemaTypes, extractJsonLdFromHtml } from "../crawl-site.mjs";
import { validatePageActions, validateSiteActions } from "../openrouter-audit.mjs";

test("client policy enforces Blind Spot brand name for shutterspot.com", () => {
  const client = applyClientPolicies({
    id: "wp-12",
    name: "Shutter Spot",
    siteUrl: "https://shutterspot.com/",
  });
  assert.equal(client.name, "Blind Spot");
  assert.equal(client.noNeoMcp, false);
});

test("client policy blocks Neo MCP for customshadesoflondon.ca", async () => {
  const client = applyClientPolicies({
    id: "wp-17",
    name: "Custom Shades of London",
    siteUrl: "https://www.customshadesoflondon.ca/",
    username: "u",
    appPassword: "p",
  });
  assert.equal(client.noNeoMcp, true);
  await assert.rejects(
    () => callNeoMcp(client, "neo-pulse_read", "get-settings", {}),
    /forbidden for customshadesoflondon\.ca/i,
  );
});

test("loads all 19 seed clients from default-properties-seed.json", () => {
  const clients = loadAllClients();
  assert.equal(clients.length, 19);
  const shutter = clients.find((c) => c.host === "shutterspot.com");
  assert.equal(shutter?.name, "Blind Spot");
});

test("extractJsonLdFromHtml parses valid and invalid JSON-LD blocks and collects @graph types", () => {
  const html = `
    <html><head>
      <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage"},{"@type":["HomeGoodsStore","Organization"]}]}</script>
      <script type="application/ld+json">{ invalid json </script>
    </head></html>
  `;
  const blocks = extractJsonLdFromHtml(html);
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].valid, true);
  assert.equal(blocks[1].valid, false);
  const types = collectSchemaTypes(blocks);
  assert.deepEqual(types.sort(), ["HomeGoodsStore", "Organization", "WebPage"]);
});

test("validatePageActions rejects disallowed schema types, empty FAQs, and fabricated reviews", () => {
  const actions = validatePageActions(
    [
      { operation: "set-page-schema", reason: "blog", arguments: { type: "BlogPosting" } },
      { operation: "set-page-schema", reason: "bad", arguments: { type: "InvalidType" } },
      { operation: "set-page-faqs", reason: "empty", arguments: { faqs: [{ question: "?", answer: "no" }] } },
      {
        operation: "set-custom-schema-meta",
        reason: "fake rating",
        arguments: { schema_type: "Service", schema: { name: "X", aggregateRating: { ratingValue: 5 } } },
      },
      {
        operation: "set-custom-schema-meta",
        reason: "valid service",
        arguments: { schema_type: "Service", schema: { name: "Custom Blinds Installation" } },
      },
    ],
    "https://example.com/test/",
  );
  assert.equal(actions.length, 2);
  assert.equal(actions[0].operation, "set-page-schema");
  assert.equal(actions[1].operation, "set-custom-schema-meta");
});

test("validateSiteActions rejects non-alpha business_type", () => {
  const actions = validateSiteActions([
    { operation: "update-business-details", reason: "bad", arguments: { business_type: "Home Goods!" } },
    { operation: "set-type-rules", reason: "ok", arguments: { rules: { page: { schema: "off" } } } },
  ]);
  assert.equal(actions.length, 1);
  assert.equal(actions[0].operation, "set-type-rules");
});
