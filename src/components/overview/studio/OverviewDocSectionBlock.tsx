import type { OverviewDocSectionBlocksProps } from "./overview-doc-section-block-types";
import { useOverviewDocSectionBlocks } from "./use-overview-doc-section-blocks";
import {
  OverviewDocAnswerSection,
  OverviewDocOverviewSection,
} from "./OverviewDocLeadSections";
import { OverviewDocFaqSection, OverviewDocPassageSections } from "./OverviewDocBodySections";

export function OverviewDocSectionBlocks({
  row,
  rowIndex,
  sitemapSource,
  siteId,
  siteUrl,
  businessName,
  isElementorRow,
  bodyHtml,
  busy,
  onUpdateRow,
  onAiAnswer,
  onAiOverview,
  onAiHeaders,
  onAiLinks,
  onAiWikipediaLink,
  onAiScenario,
  onAiInContentImage,
  onAiFaqAll,
  onAiFaqQuestion,
  onAiFaqAnswer,
  onAiElementorSection,
  onAiElementorSectionHeader,
  onAiElementorSectionContent,
  onPassageStatusChange,
  activeOptimizingSectionTitle,
}: OverviewDocSectionBlocksProps) {
  const {
    activeStepTitleKey, rewritingPassageKey,
    answerHtml, overviewHtml, coreArticleBodyHtml, parsedPassageDoc, elementorSections,
    faqEntries, commitCoreArticleBodyHtml, commitAnswerHtml, commitOverviewHtml,
    commitPassageSectionPatch,
    passageProseEditorKey, handleRewriteBlogPassage, commitElementorSection, handleRewriteElementorPassage, commitFaqEntry,
    anyBusy,
  } = useOverviewDocSectionBlocks({
    row, rowIndex, sitemapSource, siteId, siteUrl, businessName, isElementorRow, bodyHtml, busy, onUpdateRow,
    onAiAnswer, onAiOverview, onAiHeaders, onAiLinks, onAiWikipediaLink, onAiScenario, onAiInContentImage, onAiFaqAll,
    onAiFaqQuestion, onAiFaqAnswer, onAiElementorSection, onAiElementorSectionHeader, onAiElementorSectionContent,
    onPassageStatusChange, activeOptimizingSectionTitle,
  });

  return (
    <div className="flex w-full flex-col gap-0 text-base text-zinc-900">
      <OverviewDocAnswerSection
        row={row}
        rowIndex={rowIndex}
        busy={busy}
        siteUrl={siteUrl}
        onAiAnswer={onAiAnswer}
        answerHtml={answerHtml}
        activeStepTitleKey={activeStepTitleKey}
        anyBusy={anyBusy}
        commitAnswerHtml={commitAnswerHtml}
      />
      <OverviewDocOverviewSection
        row={row}
        rowIndex={rowIndex}
        busy={busy}
        siteUrl={siteUrl}
        onAiOverview={onAiOverview}
        overviewHtml={overviewHtml}
        activeStepTitleKey={activeStepTitleKey}
        anyBusy={anyBusy}
        commitOverviewHtml={commitOverviewHtml}
      />
      <OverviewDocPassageSections
        busy={busy}
        siteUrl={siteUrl}
        isElementorRow={isElementorRow}
        elementorSections={elementorSections}
        parsedPassageDoc={parsedPassageDoc}
        coreArticleBodyHtml={coreArticleBodyHtml}
        commitElementorSection={commitElementorSection}
        commitPassageSectionPatch={commitPassageSectionPatch}
        commitCoreArticleBodyHtml={commitCoreArticleBodyHtml}
        handleRewriteBlogPassage={handleRewriteBlogPassage}
        handleRewriteElementorPassage={handleRewriteElementorPassage}
        passageProseEditorKey={passageProseEditorKey}
        anyBusy={anyBusy}
        activeStepTitleKey={activeStepTitleKey}
        rewritingPassageKey={rewritingPassageKey}
      />
      <OverviewDocFaqSection
        row={row}
        rowIndex={rowIndex}
        onAiFaqAll={onAiFaqAll}
        onAiFaqQuestion={onAiFaqQuestion}
        onAiFaqAnswer={onAiFaqAnswer}
        faqEntries={faqEntries}
        commitFaqEntry={commitFaqEntry}
        anyBusy={anyBusy}
      />
    </div>
  );
}
