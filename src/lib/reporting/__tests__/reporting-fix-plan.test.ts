import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  DetailedFixPlanSchema,
  fixPlanCacheKey,
  readCachedFixPlan,
  writeCachedFixPlan,
  type DetailedFixPlan,
} from "@/lib/reporting/reporting-fix-plan";
import { buildPriorityFixExecution } from "@/lib/reporting/build-priority-fix-execution";
import { taskExecutionKindToRecipe } from "@/lib/agent-runs-types";

function createMemoryLocalStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key: string) => store.get(key) ?? null,
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
  };
}

const SAMPLE_PLAN: DetailedFixPlan = {
  reasoning: {
    observations: [
      "GSC clicks dropped 52% from 44 to 21 while impressions remained flat.",
      "Average position slipped to 29.2 on core junk removal and dumpster rental queries.",
    ],
    hypothesis:
      "If we align title tags, H1s, and LocalBusiness schema with city-level junk removal and dumpster rental intent, then CTR and average position will recover because search snippets will match local commercial queries.",
    successMetric:
      "Recover GSC clicks from 21 toward 40+ and improve average position from 29.2 within 30 days.",
  },
  execution: {
    kind: "content_optimizer",
    postCount: 0,
    optionalPrompt:
      "Rewrite title tags, H1s, and LocalBusiness schema on /junk-removal/ and /dumpster-rental/.",
  },
  overview:
    "Rewrite title tags, H1s, and LocalBusiness schema on core junk removal and dumpster rental pages to recover the 52% click drop.",
  route: "neo_mcp",
  targetPages: ["/junk-removal/", "/dumpster-rental/"],
  todos: [
    {
      title: "Capture live before snapshot",
      detail: "Read current titles, meta descriptions, H1s, and schema via Neo MCP.",
      tool: "neo_mcp",
    },
    {
      title: "Rewrite title tags and H1s",
      detail: "Lead with service + city terms and pricing clarity on both service pages.",
      tool: "neo_mcp",
    },
    {
      title: "Inject LocalBusiness and FAQ schema",
      detail: "Add structured JSON-LD matching the visible service and pricing copy.",
      tool: "neo_mcp",
    },
    {
      title: "Verify live pages and save proof",
      detail: "Capture after snapshot and append before/after section to the site Google Doc.",
      tool: "google_doc",
    },
  ],
  verification: [
    "Confirm updated title tags, H1s, and JSON-LD render on the live URLs.",
    "Confirm before/after Google Doc proof is saved in the client Drive folder.",
  ],
  expectedImpact: "Lifts average position from 29.2 and reverses the 32% organic session decline.",
};

describe("reporting-fix-plan", () => {
  beforeEach(() => {
    const mem = createMemoryLocalStorage();
    (globalThis as unknown as { localStorage: Storage }).localStorage = mem;
    (globalThis as unknown as { window: unknown }).window = { localStorage: mem };
  });

  it("validates a detailed fix plan against the schema", () => {
    const parsed = DetailedFixPlanSchema.safeParse(SAMPLE_PLAN);
    expect(parsed.success).toBe(true);
  });

  it("requires a similar-item style step on every page action", () => {
    const source = readFileSync(resolve(process.cwd(), "src/lib/reporting/reporting-fix-plan.ts"), "utf8");
    expect(source).toContain("neo-pulse-reporting-fix-plan:v14:");
    expect(source).toContain("find one similar live item on this site");
    expect(source).toContain("match that design on the target page named by the task goal");
    expect(source).toContain("The selected Priority Fix title is the task goal");
    expect(source).toContain("If the title says Build, the plan builds that work through the last step and the expected impact");
    expect(source).toContain("If the title says Build, name the new guides or pages this plan will create");
    expect(source).toContain("Do not rewrite the goal into an update or upgrade of existing pages");
    expect(source).not.toContain("rewrite the plan as an update to those existing pages");
    const sevenTodos = {
      ...SAMPLE_PLAN,
      todos: [
        ...SAMPLE_PLAN.todos,
        {
          title: "Find a similar live page and match its style",
          detail: "Read the similar location page layout, then match that design on the target page.",
          tool: "neo_mcp" as const,
        },
        {
          title: "Check the matched layout on mobile",
          detail: "Confirm the new section uses the same width and placement as the similar live item.",
          tool: "neo_mcp" as const,
        },
        {
          title: "Save the matched before and after proof",
          detail: "Capture the styled section on the live page and save the proof.",
          tool: "google_doc" as const,
        },
      ],
    };
    expect(DetailedFixPlanSchema.safeParse(sevenTodos).success).toBe(true);
  });

  it("isolates cache keys by fingerprint, siteId, and fix title", () => {
    expect(fixPlanCacheKey("fp-1", "site-a", "Fix A")).not.toBe(fixPlanCacheKey("fp-1", "site-a", "Fix B"));
    expect(fixPlanCacheKey("fp-1", "site-a", "Fix A")).not.toBe(fixPlanCacheKey("fp-1", "site-b", "Fix A"));
    expect(fixPlanCacheKey("fp-1", "site-a", "Fix A")).not.toBe(fixPlanCacheKey("fp-2", "site-a", "Fix A"));
  });

  it("returns cached plan only when fingerprint, siteId, and fix title match", () => {
    writeCachedFixPlan("fp-1", "site-a", "Fix A", {
      version: 1,
      fingerprint: "fp-1",
      generatedAt: "2026-12-09T16:50:00.000Z",
      plan: SAMPLE_PLAN,
    });

    const hit = readCachedFixPlan("fp-1", "site-a", "Fix A");
    expect(hit?.plan.overview).toBe(SAMPLE_PLAN.overview);
    expect(hit?.plan.reasoning.hypothesis).toBe(SAMPLE_PLAN.reasoning.hypothesis);

    expect(readCachedFixPlan("fp-1", "site-a", "Fix B")).toBeNull();
    expect(readCachedFixPlan("fp-2", "site-a", "Fix A")).toBeNull();
  });

  it("routes neo_mcp fixes to the neo_mcp_edit runner with resolved absolute URLs", () => {
    const cfg = buildPriorityFixExecution({
      siteId: "site-a",
      siteName: "You Junk It",
      siteUrl: "https://youjunkit.ca",
      fix: { title: "Fix titles on core pages", route: "neo_mcp" },
      plan: SAMPLE_PLAN,
    });
    expect(cfg.executionKind).toBe("neo_mcp_edit");
    expect(taskExecutionKindToRecipe(cfg.executionKind)).toBe("neo_mcp_edit");
    expect(cfg.executionPayload.targetUrls).toEqual([
      "https://youjunkit.ca/junk-removal/",
      "https://youjunkit.ca/dumpster-rental/",
    ]);
    expect(cfg.executionPayload.updateMode).toBeUndefined();
  });

  it("builds post_creator execution payload in draft mode", () => {
    const cfg = buildPriorityFixExecution({
      siteId: "site-b",
      siteName: "Blind Spot",
      siteUrl: "https://shutterspot.com",
      fix: { title: "Build Hunter Douglas vs ALTA comparison guides", route: "creator_studio" },
      plan: {
        ...SAMPLE_PLAN,
        route: "creator_studio",
        execution: {
          kind: "post_creator",
          postCount: 2,
          optionalPrompt: "Write 2 comparison guides for Hunter Douglas vs ALTA.",
        },
      },
    });
    expect(cfg.executionKind).toBe("post_creator");
    expect(cfg.executionPayload.postCount).toBe(2);
    expect(cfg.executionPayload.postDestination).toBe("publish");
    expect(cfg.executionPayload.scheduleDraftOnly).toBe(false);
  });

  it("routes meta-tag fixes on location pages to neo_mcp, never content_optimizer_meta", () => {
    const cfg = buildPriorityFixExecution({
      siteId: "site-c",
      siteName: "Blind Spot",
      siteUrl: "https://shutterspot.com",
      fix: { title: "Rewrite title tags for CTR", route: "neo_mcp" },
      plan: {
        ...SAMPLE_PLAN,
        targetPages: ["/location/sacramento/"],
        execution: {
          kind: "content_optimizer_meta",
          postCount: 0,
          optionalPrompt: "Rewrite title and meta description on /location/sacramento/.",
        },
      },
    });
    expect(cfg.executionKind).toBe("neo_mcp_edit");
    expect(cfg.executionPayload.targetUrls).toEqual(["https://shutterspot.com/location/sacramento/"]);
  });

  it("routes service-area page fixes to neo_mcp even when the cached plan says creator_studio", () => {
    const cfg = buildPriorityFixExecution({
      siteId: "site-d",
      siteName: "Blind Spot",
      siteUrl: "https://shutterspot.com",
      fix: { title: "Update local service-area pages for consultations", route: "creator_studio" },
      plan: {
        ...SAMPLE_PLAN,
        route: "neo_mcp",
        targetPages: ["/location/sacramento/", "/location/rocklin/"],
        execution: {
          kind: "sap_generator",
          postCount: 2,
          optionalPrompt: "Update local service-area pages for consultations.",
        },
      } as unknown as DetailedFixPlan,
    });
    expect(cfg.executionKind).toBe("neo_mcp_edit");
    expect(cfg.executionPayload.targetUrls).toEqual([
      "https://shutterspot.com/location/sacramento/",
      "https://shutterspot.com/location/rocklin/",
    ]);
  });

  it("maps legacy cached sap_generator creator_studio plans to post_creator", () => {
    const cfg = buildPriorityFixExecution({
      siteId: "site-d",
      siteName: "Blind Spot",
      siteUrl: "https://shutterspot.com",
      fix: { title: "Create local guides", route: "creator_studio" },
      plan: {
        ...SAMPLE_PLAN,
        route: "creator_studio",
        targetPages: [],
        execution: {
          kind: "sap_generator",
          postCount: 2,
          optionalPrompt: "Create new local service-area content.",
        },
      } as unknown as DetailedFixPlan,
    });
    expect(cfg.executionKind).toBe("post_creator");
    expect(cfg.executionPayload.postCount).toBe(2);
  });

  it("forwards jobTitle and complete job description (overview, todos, verification, goal) for neo_mcp_edit", () => {
    const cfg = buildPriorityFixExecution({
      siteId: "site-e",
      siteName: "Blind Spot",
      siteUrl: "https://shutterspot.com",
      fix: { title: "Add FAQ blocks to shutter and shade pages", route: "neo_mcp" },
      plan: {
        ...SAMPLE_PLAN,
        route: "neo_mcp",
        overview: "Add concise buyer FAQs to each product page.",
        targetPages: ["/hunter-douglas/shutters/"],
        todos: [
          { title: "Inspect page", detail: "Check existing FAQ fields before writing." },
          { title: "Add FAQs", detail: "Insert 4 buyer FAQs via the site owner tool." },
        ],
        verification: ["Fetch live URL and confirm FAQ text renders."],
        execution: {
          kind: "content_optimizer",
          postCount: 0,
          optionalPrompt: "Focus on Sacramento and Reno homeowners.",
        },
      },
    });
    expect(cfg.executionKind).toBe("neo_mcp_edit");
    expect(cfg.executionPayload.jobTitle).toBe("Add FAQ blocks to shutter and shade pages");
    expect(cfg.executionPayload.optionalPrompt).toContain("Job: Add FAQ blocks to shutter and shade pages");
    expect(cfg.executionPayload.optionalPrompt).toContain("Add concise buyer FAQs to each product page.");
    expect(cfg.executionPayload.optionalPrompt).toContain("1. Inspect page - Check existing FAQ fields before writing.");
    expect(cfg.executionPayload.optionalPrompt).toContain("Fetch live URL and confirm FAQ text renders.");
    expect(cfg.executionPayload.optionalPrompt).toContain("Focus on Sacramento and Reno homeowners.");
  });
});
