import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const extract = JSON.parse(readFileSync("test-output/newsletter-doc-rewrite/extract.json", "utf8"));
const dir = "C:/Users/Sean Craig/wpstaging/sites/neopulse.local/data/php/neo-pulse-data/teams/1/executions";
const byUrl = new Map();

function norm(url) {
  return String(url || "").replace(/\/$/, "");
}

for (const name of readdirSync(dir)) {
  if (!name.endsWith(".json")) continue;
  let data;
  try {
    data = JSON.parse(readFileSync(join(dir, name), "utf8"));
  } catch {
    continue;
  }
  const edits = data?.result?.pageEdits || data?.pageEdits || [];
  for (const edit of edits) {
    if (!edit?.url || edit.before == null) continue;
    byUrl.set(norm(edit.url), { file: name, before: edit.before });
  }
}

const missing = [];
for (const doc of extract.docs) {
  for (const page of doc.pages || []) {
    if (page.kind === "new" || page.before) continue;
    const url = norm(page.after?.url);
    let hit = byUrl.get(url);
    if (!hit) {
      for (const [key, value] of byUrl) {
        if (key.includes(url) || url.includes(key)) {
          hit = value;
          break;
        }
      }
    }
    missing.push({
      client: doc.client,
      fileId: doc.fileId,
      url,
      stored: Boolean(hit),
      before: hit ? hit.before : null,
    });
  }
}

console.log(
  JSON.stringify(
    {
      emptyUpdated: missing.length,
      withStored: missing.filter((row) => row.stored).length,
      rows: missing.map((row) => ({
        client: row.client,
        url: row.url,
        stored: row.stored,
        before: row.before,
      })),
    },
    null,
    2,
  ),
);
