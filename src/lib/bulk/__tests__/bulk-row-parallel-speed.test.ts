import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { runHarnessHtmlQualityControl } from "@/lib/content-generation/harness-html-quality-control";

const postOpenRouterAppChatMock = vi.fn();

vi.mock("@/lib/openrouter-app-api", () => ({
  postOpenRouterAppChat: (...args: unknown[]) => postOpenRouterAppChatMock(...args),
}));

const REPO_ROOT = resolve(__dirname, "../../../..");

function readWorkspaceFile(relPath: string): string {
  return readFileSync(resolve(REPO_ROOT, relPath), "utf8");
}

describe("Auto SEO parallel speed and instant publish completion", () => {
  it("defaults bulk-markdown-content-harness to parallel Promise.all sections unless sequentialHarnessSections === true", () => {
    const src = readWorkspaceFile("src/lib/bulk/bulk-markdown-content-harness.ts");
    expect(src).toContain("if (options.sequentialHarnessSections === true)");
    expect(src).not.toContain("if (options.sequentialHarnessSections !== false)");
  });

  it("grounds parallel Overview and body sections on Answer before Promise.all", () => {
    const src = readWorkspaceFile("src/lib/bulk/bulk-markdown-content-harness.ts");
    const sequentialEnd = src.indexOf("return finalizeStitchedHarnessHtml(sequentialHtml);");
    expect(sequentialEnd).toBeGreaterThan(-1);
    const parallelBranch = src.slice(sequentialEnd);
    const answerIdx = parallelBranch.indexOf('title: "Answer"');
    const personaIdx = parallelBranch.indexOf("await ensureIllustrativePersonaCached(answerMd)");
    const promiseAllIdx = parallelBranch.indexOf("const [overviewIsolated, ...bodyIsolated] = await Promise.all([");
    expect(answerIdx).toBeGreaterThan(-1);
    expect(personaIdx).toBeGreaterThan(answerIdx);
    expect(promiseAllIdx).toBeGreaterThan(personaIdx);
    expect(parallelBranch).toContain("answerSectionHtml: answerMd");
    expect(parallelBranch).not.toMatch(
      /await ensureIllustrativePersonaCached\(\);\s*\n\s*\/\/ Warm OpenRouter/,
    );
  });

  it("starts FAQ bundle and SEO meta generation before awaiting blueprint drafting so FAQ runs in parallel", () => {
    const checklistPhaseSrc = readWorkspaceFile(
      "src/lib/bulk/bulk-row-checklist-blueprint-phase.ts",
    );
    const faqStartIdx = checklistPhaseSrc.indexOf("const prestartedFaqBundlePromise");
    const metaStartIdx = checklistPhaseSrc.indexOf("const prestartedMetaDescriptionPromise");
    const blueprintAwaitIdx = checklistPhaseSrc.indexOf(
      "const [resolvedLinkTargetsPlan, blueprintDraft] = await Promise.all([",
    );

    expect(faqStartIdx).toBeGreaterThan(-1);
    expect(metaStartIdx).toBeGreaterThan(-1);
    expect(blueprintAwaitIdx).toBeGreaterThan(-1);
    expect(faqStartIdx).toBeLessThan(blueprintAwaitIdx);
    expect(metaStartIdx).toBeLessThan(blueprintAwaitIdx);

    const contentPhaseSrc = readWorkspaceFile("src/lib/bulk/bulk-row-content-media-phase.ts");
    expect(contentPhaseSrc).toContain("if (prestartedFaqBundlePromise)");
    expect(contentPhaseSrc).toContain("if (prestartedMetaDescriptionPromise)");
    expect(contentPhaseSrc).toContain("alwaysRunEditorialAudit: true");
  });

  it("does not block WordPress publish return on runDecisionAuditTask", () => {
    const pipelineSrc = readWorkspaceFile("src/lib/bulk/bulk-row-pipeline.ts");
    expect(pipelineSrc).not.toContain(
      "await Promise.all([runWordPressPublishTask(), runDecisionAuditTask()])",
    );
    expect(pipelineSrc).toContain("if (isExistingPostUpdate)");
    expect(pipelineSrc).toContain("await runWordPressPublishTask();");
  });

  it("runs existing-post WordPress body update and ACF/SEO sync in parallel and emits onRowPublished last", () => {
    const publishSrc = readWorkspaceFile("src/lib/bulk/bulk-wordpress-publish-row.ts");
    expect(publishSrc).toContain("const [updateResult, parallelAcfSync] = await Promise.all([");
    expect(publishSrc).toContain("skipBodyFaqUpdate: true");

    const updatedProgressIdx = publishSrc.indexOf("WordPress post ${verb} on ${site.name}");
    const rowPublishedIdx = publishSrc.indexOf("options.onRowPublished?.({");
    expect(updatedProgressIdx).toBeGreaterThan(-1);
    expect(rowPublishedIdx).toBeGreaterThan(updatedProgressIdx);
  });

  it("clears Auto SEO row status and batch completion immediately in onRowPublished and ignores trailing updated status", () => {
    const batchRunnerSrc = readWorkspaceFile("src/lib/overview/auto-seo-batch-runner.ts");
    expect(batchRunnerSrc).toContain("sequentialHarnessSections: false");
    expect(batchRunnerSrc).toContain('lower.includes("post updated")');

    const hookSrc = readWorkspaceFile(
      "src/hooks/overview/use-overview-tab-auto-seo-optimize-all.ts",
    );
    expect(hookSrc).toContain('status: "idle"');
    expect(hookSrc).toContain('[url]: "completed" as const');

    const canvasSrc = readWorkspaceFile(
      "src/components/overview/studio/OverviewVisualDocCanvas.tsx",
    );
    expect(canvasSrc).toContain("busy && rowNotFinished");
    expect(canvasSrc).not.toContain('s.toLowerCase().startsWith("published ")');
  });

  it("skips LLM round-trip in runHarnessHtmlQualityControl when clean HTML runs with alwaysRunEditorialAudit: false", async () => {
    postOpenRouterAppChatMock.mockReset();
    const cleanHtml =
      '<section id="answer"><h2>Answer</h2><p>Professional window blind repairs restore lift cords, tilt gears, and brackets without replacing healthy headrails.</p></section>';

    const out = await runHarnessHtmlQualityControl({
      html: cleanHtml,
      apiKey: "test-key",
      siteUrl: "https://intheshadeflorida.com",
      alwaysRunEditorialAudit: false,
    });

    expect(out).toContain("Professional window blind repairs");
    expect(postOpenRouterAppChatMock).not.toHaveBeenCalled();
  });

  it("caps runHarnessHtmlQualityControl to at most one LLM pass", () => {
    const qcSrc = readWorkspaceFile(
      "src/lib/content-generation/harness-html-quality-control.ts",
    );
    expect(qcSrc).not.toContain("pass <= 2");
    expect(qcSrc).not.toContain("(Pass ${pass}/2)");
  });
});
