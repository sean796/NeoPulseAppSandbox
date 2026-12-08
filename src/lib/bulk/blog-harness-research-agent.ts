import type { AgentConfig } from "@/types/agent-config";

/** Stable id for the mandatory Research harness section (after the last body H2, before References & FAQ). */
export const BLOG_HARNESS_RESEARCH_AGENT_ID = "research-section";

/** Fixed anchor id for the Research H2. */
export const HARNESS_RESEARCH_ANCHOR_ID = "research";

/** Heading text for the Research section. */
export const BLOG_HARNESS_RESEARCH_TITLE = "Research";

/**
 * Synthetic mandatory harness section: one concise, topic-specific research paragraph
 * grounded in verified specs, local installation standards, primary sources, and field findings.
 * Prompt specifics live in `generateSingleSectionPrompt` (keyed by this agent id).
 */
export function buildBlogHarnessResearchAgent(): AgentConfig {
  return {
    id: BLOG_HARNESS_RESEARCH_AGENT_ID,
    step: 999,
    title: BLOG_HARNESS_RESEARCH_TITLE,
    description:
      "Mandatory Research section: one concise, authoritative paragraph (3-4 complete sentences) detailing the exact product specifications, manufacturer documentation, local standards, and field measurement criteria verified for this topic and connected business. Sits immediately before References and FAQ. Never generic boilerplate, bullet lists, or invented studies.",
    features: [],
    headingLevel: 1,
  };
}

export function isBlogHarnessResearchAgent(agent: Pick<AgentConfig, "id" | "title">): boolean {
  if (agent.id === BLOG_HARNESS_RESEARCH_AGENT_ID) return true;
  const title = (agent.title ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  return (
    title === "research" ||
    title === "our research" ||
    title === "research & methodology" ||
    title === "research and methodology" ||
    title === "research & fact-checking" ||
    title === "research and fact-checking"
  );
}
