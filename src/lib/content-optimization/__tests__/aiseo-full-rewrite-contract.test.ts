import { describe, expect, it } from "vitest";
import {
  AISEO_FAQ_INTEGRITY_RULE,
  AISEO_FULL_REWRITE_SYSTEM_RULE,
  AISEO_INTEGRITY_SYSTEM_RULE,
  assertAiseoBodyPlainChanged,
} from "@/lib/content-optimization/aiseo-full-rewrite-contract";

describe("aiseo-full-rewrite-contract", () => {
  it("keeps the full-rewrite system rule non-empty", () => {
    expect(AISEO_FULL_REWRITE_SYSTEM_RULE.length).toBeGreaterThan(80);
    expect(AISEO_FULL_REWRITE_SYSTEM_RULE).toMatch(/FROM-SCRATCH REWRITE/i);
  });

  it("encodes Neo MCP integrity phrases for pricing units, self-link, hollow scenario, and CDN link text", () => {
    expect(AISEO_INTEGRITY_SYSTEM_RULE).toMatch(/pricing unit/i);
    expect(AISEO_INTEGRITY_SYSTEM_RULE).toMatch(/unsourced dollar/i);
    expect(AISEO_INTEGRITY_SYSTEM_RULE).toMatch(/self-link/i);
    expect(AISEO_INTEGRITY_SYSTEM_RULE).toMatch(/query paste/i);
    expect(AISEO_INTEGRITY_SYSTEM_RULE).toMatch(/hollow stubs/i);
    expect(AISEO_INTEGRITY_SYSTEM_RULE).toMatch(/CDN/i);
    expect(AISEO_INTEGRITY_SYSTEM_RULE).toMatch(/media-library/i);
  });

  it("exposes a FAQ integrity twin with pricing and self-link bans", () => {
    expect(AISEO_FAQ_INTEGRITY_RULE).toMatch(/pricing unit/i);
    expect(AISEO_FAQ_INTEGRITY_RULE).toMatch(/self-link/i);
    expect(AISEO_FAQ_INTEGRITY_RULE).toMatch(/query-paste/i);
  });

  it("assertAiseoBodyPlainChanged rejects empty prose only", () => {
    expect(() => assertAiseoBodyPlainChanged("before", "  ")).toThrow(/empty/i);
    expect(() => assertAiseoBodyPlainChanged("before", "Fresh body copy.")).not.toThrow();
  });
});
