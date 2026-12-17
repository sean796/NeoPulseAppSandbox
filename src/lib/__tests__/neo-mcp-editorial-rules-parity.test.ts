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

  it("requires FAQ jobs to match existing FAQ placement and style", () => {
    expect(phpSource).toContain("preflight.existingFaqPlacement");
    expect(phpSource).toContain("centered full-width section");
    expect(phpSource).toContain("Do not put it in a side column");
    expect(phpSource).toContain("Do not return ok: false because the template does not render");
    const loopSource = readFileSync(
      resolve(process.cwd(), "wordpress-plugins/neo-pulse-app/includes/neo-mcp-page-edit/class-neo-mcp-agent-loop.php"),
      "utf8",
    );
    expect(loopSource).toContain("existingFaqPlacement");
    expect(loopSource).toContain("existingFaqStyle");
    expect(loopSource).toContain("liveVisible");
    expect(loopSource).toContain("neo-mcp_elementor");
    expect(loopSource).toContain("Never return ok:false because a template does not render");
    expect(loopSource).toContain("const MAX_TURNS");
    expect(loopSource).toContain("const FINISH_TURNS");
    expect(loopSource).toContain("is_premature_template_stop");
    expect(loopSource).toContain("FORBIDDEN STOP");
    expect(loopSource).toContain("tools STILL ENABLED");
  });

  it("requires every page action to find a similar live item and match its style", () => {
    expect(phpSource).toContain("SIMILAR ITEM STYLE MATCH (MANDATORY FOR EVERY PAGE ACTION)");
    expect(phpSource).toContain("find one similar live item on this site");
    expect(phpSource).toContain("Write the new or updated element to match that design");
    const loopSource = readFileSync(
      resolve(process.cwd(), "wordpress-plugins/neo-pulse-app/includes/neo-mcp-page-edit/class-neo-mcp-agent-loop.php"),
      "utf8",
    );
    expect(loopSource).toContain("TURN 1 = STYLE MATCH, THEN WRITE");
    expect(loopSource).toContain("find one similar live item");
    expect(loopSource).toContain("similarly designed element");
  });
});
