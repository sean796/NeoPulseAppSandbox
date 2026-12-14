import { describe, expect, it } from "vitest";
import {
  BLOG_META_AGENT_SYSTEM,
  SAP_META_AGENT_SYSTEM,
} from "@/lib/local-analysis/entity-sap-meta-agent";

describe("entity SAP and blog meta agent contracts", () => {
  it("tells the SAP meta agent to write from context and never paste the keyword", () => {
    expect(SAP_META_AGENT_SYSTEM).toContain("Never copy or paste this string");
    expect(SAP_META_AGENT_SYSTEM).toContain("Need {keyword}?");
    expect(SAP_META_AGENT_SYSTEM).not.toContain("include this phrase **exactly once**");
  });

  it("tells the blog meta agent to write from context and never paste the keyword", () => {
    expect(BLOG_META_AGENT_SYSTEM).toContain("copying, pasting, or quoting the keyword string");
    expect(BLOG_META_AGENT_SYSTEM).not.toContain("Include the focus keyword phrase exactly once");
  });
});
