import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { GLOBAL_FORBIDDEN_PHRASES, GLOBAL_FORBIDDEN_WORDS } from "@/lib/content-word-blocklist-data";

const PHP_RULES_PATH = resolve(
  process.cwd(),
  "wordpress-plugins/neo-pulse-app/includes/neo-mcp-page-edit/class-neo-mcp-editorial-rules.php",
);

describe("Neo MCP stored editorial rules parity", () => {
  const phpSource = readFileSync(PHP_RULES_PATH, "utf8");

  it("contains every word from GLOBAL_FORBIDDEN_WORDS", () => {
    for (const word of GLOBAL_FORBIDDEN_WORDS) {
      expect(phpSource, `Missing forbidden word: ${word}`).toContain(`'${word}'`);
    }
  });

  it("contains every phrase from GLOBAL_FORBIDDEN_PHRASES", () => {
    for (const phrase of GLOBAL_FORBIDDEN_PHRASES) {
      const escapedSingle = phrase.includes("'") ? `"${phrase}"` : `'${phrase}'`;
      expect(phpSource, `Missing forbidden phrase: ${phrase}`).toContain(escapedSingle);
    }
  });

  it("enforces Blind Magic dropdown accordion FAQ markup and zero em dashes", () => {
    expect(phpSource).toContain('<div class="flo-faq">');
    expect(phpSource).toContain("<details open>");
    expect(phpSource).toContain("<summary>");
    expect(phpSource).toContain("U+2014");
    expect(phpSource).toContain("Blind Spot");
  });
});
