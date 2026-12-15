import { OverviewSectionProseEditor } from "@/components/overview/OverviewSectionProseEditor";
import { wrapOverviewSectionHtml } from "@/lib/overview/wrap-overview-section-html";
import { StudioDocSectionShell } from "./studio-doc-section-shell";
import type { OverviewDocSectionBlocksProps } from "./overview-doc-section-block-types";
import type { useOverviewDocSectionBlocks } from "./use-overview-doc-section-blocks";

function unwrapFloOverview(html: string): string {
  const match = html
    .trim()
    .match(/^<div\b[^>]*class=["']flo-overview["'][^>]*>([\s\S]*)<\/div>\s*$/i);
  return match ? match[1].trim() : html;
}

function firstH2Title(html: string, fallback: string): string {
  const match = unwrapFloOverview(html).match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
  if (!match) return fallback;
  return match[1].replace(/<[^>]+>/g, "").trim() || fallback;
}

function bodyAfterFirstH2(html: string): string {
  return unwrapFloOverview(html)
    .replace(/<h2[^>]*>[\s\S]*?<\/h2>/i, "")
    .trim();
}

function stitchLeadSectionHtml(existingHtml: string, title: string, bodyHtml: string): string {
  const inner = unwrapFloOverview(existingHtml);
  const open = inner.match(/<h2([^>]*)>/i);
  const attrs = open?.[1] ?? "";
  return `<h2${attrs}>${title}</h2>\n${bodyHtml}`;
}

type OverviewDocSectionState = ReturnType<typeof useOverviewDocSectionBlocks>;

export type OverviewDocAnswerSectionProps = Pick<
  OverviewDocSectionBlocksProps,
  "row" | "rowIndex" | "busy" | "siteUrl" | "onAiAnswer"
> &
  Pick<
    OverviewDocSectionState,
    "answerHtml" | "activeStepTitleKey" | "anyBusy" | "commitAnswerHtml"
  >;

export function OverviewDocAnswerSection({
  row,
  rowIndex,
  busy,
  siteUrl,
  onAiAnswer,
  answerHtml,
  activeStepTitleKey,
  anyBusy,
  commitAnswerHtml,
}: OverviewDocAnswerSectionProps) {
  if (!answerHtml) return null;

  const title = firstH2Title(answerHtml, "Answer");
  const bodyHtml = bodyAfterFirstH2(answerHtml);
  const rewrite = () => void onAiAnswer(rowIndex);
  const active =
    row.status === "ai-answer" || (busy && activeStepTitleKey === "answer");

  return (
    <StudioDocSectionShell
      id="studio-sec-answer"
      ariaLabel="Direct Answer Block"
      active={active}
    >
      <OverviewSectionProseEditor
        key={`answer-${bodyHtml.length}-${bodyHtml.slice(0, 48)}`}
        value={bodyHtml}
        readOnly={anyBusy}
        siteUrl={siteUrl}
        placeholder="Write answer copy..."
        title={title}
        onTitleChange={(next) =>
          commitAnswerHtml(stitchLeadSectionHtml(answerHtml, next, bodyHtml))
        }
        titlePlaceholder="Answer heading"
        titleAriaLabel="Answer heading"
        aiActions={{
          disabled: anyBusy,
          onHeader: rewrite,
          onCopy: rewrite,
          onBoth: rewrite,
          headerTitle: "Rewrite Answer heading",
          copyTitle: "Rewrite Answer copy",
          bothTitle: "Rewrite Answer heading and copy",
        }}
        onChange={(nextBody) =>
          commitAnswerHtml(stitchLeadSectionHtml(answerHtml, title, nextBody))
        }
      />
    </StudioDocSectionShell>
  );
}

export type OverviewDocOverviewSectionProps = Pick<
  OverviewDocSectionBlocksProps,
  "row" | "rowIndex" | "busy" | "siteUrl" | "onAiOverview"
> &
  Pick<
    OverviewDocSectionState,
    "overviewHtml" | "activeStepTitleKey" | "anyBusy" | "commitOverviewHtml"
  >;

export function OverviewDocOverviewSection({
  row,
  rowIndex,
  busy,
  siteUrl,
  onAiOverview,
  overviewHtml,
  activeStepTitleKey,
  anyBusy,
  commitOverviewHtml,
}: OverviewDocOverviewSectionProps) {
  if (!overviewHtml) return null;

  const title = firstH2Title(overviewHtml, "Overview");
  const bodyHtml = bodyAfterFirstH2(overviewHtml);
  const rewrite = () => void onAiOverview(rowIndex);
  const active =
    row.status === "ai-overview" || (busy && activeStepTitleKey === "overview");
  const commit = (nextTitle: string, nextBody: string) => {
    commitOverviewHtml(
      wrapOverviewSectionHtml(stitchLeadSectionHtml(overviewHtml, nextTitle, nextBody)),
    );
  };

  return (
    <StudioDocSectionShell
      id="studio-sec-overview"
      ariaLabel="Overview and Citations Block"
      active={active}
    >
      <OverviewSectionProseEditor
        key={`overview-${bodyHtml.length}-${bodyHtml.slice(0, 48)}`}
        value={bodyHtml}
        readOnly={anyBusy}
        siteUrl={siteUrl}
        placeholder="Write overview copy..."
        title={title}
        onTitleChange={(next) => commit(next, bodyHtml)}
        titlePlaceholder="Overview heading"
        titleAriaLabel="Overview heading"
        aiActions={{
          disabled: anyBusy,
          onHeader: rewrite,
          onCopy: rewrite,
          onBoth: rewrite,
          headerTitle: "Rewrite Overview heading",
          copyTitle: "Rewrite Overview copy",
          bothTitle: "Rewrite Overview heading and copy",
        }}
        onChange={(nextBody) => commit(title, nextBody)}
      />
    </StudioDocSectionShell>
  );
}
