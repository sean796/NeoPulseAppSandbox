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
  site,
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
    passageProseEditorKey, handleRewriteBlogPassage, commitElementorSection, handleRewriteElementorPassage,
    handlePlaceBlogPassageMedia, handlePlaceElementorPassageMedia, handlePlaceLeadMedia,
    handleSectionLocalImage, handleSectionWikipediaLinks, handleRewriteLeadLinks, handleRewriteLeadH3, commitFaqEntry,
    anyBusy, isSapSource,
  } = useOverviewDocSectionBlocks({
    row, rowIndex, sitemapSource, site, siteId, siteUrl, businessName, isElementorRow, bodyHtml, busy, onUpdateRow,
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
        handleRewriteLeadLinks={handleRewriteLeadLinks}
        handleRewriteLeadH3={handleRewriteLeadH3}
        handlePlaceLeadMedia={handlePlaceLeadMedia}
        handleSectionLocalImage={handleSectionLocalImage}
        handleSectionWikipediaLinks={isSapSource ? handleSectionWikipediaLinks : undefined}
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
        handleRewriteLeadLinks={handleRewriteLeadLinks}
        handleRewriteLeadH3={handleRewriteLeadH3}
        handlePlaceLeadMedia={handlePlaceLeadMedia}
        handleSectionLocalImage={handleSectionLocalImage}
        handleSectionWikipediaLinks={isSapSource ? handleSectionWikipediaLinks : undefined}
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
        handlePlaceBlogPassageMedia={handlePlaceBlogPassageMedia}
        handlePlaceElementorPassageMedia={handlePlaceElementorPassageMedia}
        handleSectionLocalImage={handleSectionLocalImage}
        handleSectionWikipediaLinks={isSapSource ? handleSectionWikipediaLinks : undefined}
        passageProseEditorKey={passageProseEditorKey}
        anyBusy={anyBusy}
        activeStepTitleKey={activeStepTitleKey}
        rewritingPassageKey={rewritingPassageKey}
      />
      <OverviewDocFaqSection
        row={row}
        rowIndex={rowIndex}
        onAiFaqAll={onAiFaqAll}
        faqEntries={faqEntries}
        commitFaqEntry={commitFaqEntry}
        anyBusy={anyBusy}
      />
    </div>
  );
}
