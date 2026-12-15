import { useLayoutEffect, useRef } from "react";
import { CircleHelp, Wand2 } from "lucide-react";
import { OverviewSectionProseEditor } from "@/components/overview/OverviewSectionProseEditor";
import {
  CONTENT_OPTIMIZER_ACTIVE_ROW_HIGHLIGHT_CLASS,
  CONTENT_OPTIMIZER_ACTIVE_ROW_TEXT_CLASS,
} from "@/components/overview/overview-tab/overview-tab-content-constants";
import { PROPERTY_CANDY_PILL_BASE } from "@/components/integrations/wordpress/property-candy-icon-btn";
import { OPT_PROFILE_CANDY_HEX } from "@/components/overview/studio/opt-solid-neon-btn";
import { cn } from "@/lib/utils";
import { Field, TextareaField } from "@/ui";
import { StudioDocSectionShell } from "./studio-doc-section-shell";
import type { OverviewDocSectionBlocksProps } from "./overview-doc-section-block-types";
import type { useOverviewDocSectionBlocks } from "./use-overview-doc-section-blocks";

/** FAQ All pill: muted Document-bar candy olive (OPT_PROFILE_CANDY_HEX.report). */
const FAQ_SOLID_PILL = cn(
  PROPERTY_CANDY_PILL_BASE,
  "text-white [&_svg]:text-white",
);
const FAQ_PILL_STYLE = { backgroundColor: OPT_PROFILE_CANDY_HEX.report } as const;

function fitFaqAnswerHeight(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}

/** Answer well grows with copy; no internal scrollbar. */
function FaqAnswerField({
  value,
  onChange,
  ariaLabel,
}: {
  value: string;
  onChange: (next: string) => void;
  ariaLabel: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    fitFaqAnswerHeight(ref.current);
  }, [value]);
  return (
    <TextareaField
      ref={ref}
      value={value}
      onChange={(e) => {
        fitFaqAnswerHeight(e.currentTarget);
        onChange(e.target.value);
      }}
      rows={1}
      placeholder="FAQ answer"
      aria-label={ariaLabel}
      className="!min-h-0 !overflow-hidden !bg-white !text-zinc-900 [field-sizing:content]"
    />
  );
}

type OverviewDocSectionState = ReturnType<typeof useOverviewDocSectionBlocks>;

export type OverviewDocPassageSectionsProps = Pick<
  OverviewDocSectionBlocksProps,
  "busy" | "siteUrl" | "isElementorRow"
> &
  Pick<
    OverviewDocSectionState,
    | "elementorSections"
    | "parsedPassageDoc"
    | "coreArticleBodyHtml"
    | "commitElementorSection"
    | "commitPassageSectionPatch"
    | "commitCoreArticleBodyHtml"
    | "handleRewriteBlogPassage"
    | "handleRewriteElementorPassage"
    | "handlePlaceBlogPassageMedia"
    | "handlePlaceElementorPassageMedia"
    | "handleSectionLocalImage"
    | "passageProseEditorKey"
    | "anyBusy"
    | "activeStepTitleKey"
    | "rewritingPassageKey"
  > & {
    /** Entity (SAP) only; omit on pages/posts so Links stays a single button. */
    handleSectionWikipediaLinks?: () => void | Promise<void>;
  };

export function OverviewDocPassageSections({
  busy,
  siteUrl,
  isElementorRow,
  elementorSections,
  parsedPassageDoc,
  coreArticleBodyHtml,
  commitElementorSection,
  commitPassageSectionPatch,
  commitCoreArticleBodyHtml,
  handleRewriteBlogPassage,
  handleRewriteElementorPassage,
  handlePlaceBlogPassageMedia,
  handlePlaceElementorPassageMedia,
  handleSectionLocalImage,
  handleSectionWikipediaLinks,
  passageProseEditorKey,
  anyBusy,
  activeStepTitleKey,
  rewritingPassageKey,
}: OverviewDocPassageSectionsProps) {
  return (
      <section className="flex flex-col gap-0" aria-label="Passage-Level Sections">
        {isElementorRow && elementorSections.length > 0 ? (
          elementorSections.map((sec, secIdx) => {
            const isHeaderRunning = rewritingPassageKey === `${sec.id}:header`;
            const isH3Running = rewritingPassageKey === `${sec.id}:h3`;
            const isCopyRunning = rewritingPassageKey === `${sec.id}:copy`;
            const isBothRunning = rewritingPassageKey === `${sec.id}:both`;
            const isLinksRunning = rewritingPassageKey === `${sec.id}:links`;
            const isImageRunning = rewritingPassageKey === `${sec.id}:image`;
            const isVideoRunning = rewritingPassageKey === `${sec.id}:video`;
            const isPassageActive =
              isHeaderRunning ||
              isH3Running ||
              isCopyRunning ||
              isBothRunning ||
              isLinksRunning ||
              isImageRunning ||
              isVideoRunning ||
              (busy &&
                activeStepTitleKey.length > 0 &&
                sec.title.trim().toLowerCase() === activeStepTitleKey);

            return (
              <StudioDocSectionShell
                key={sec.id || secIdx}
                id={`studio-sec-h2-${secIdx}`}
                ariaLabel={`Section ${secIdx + 1}`}
                active={isPassageActive}
              >
                <OverviewSectionProseEditor
                  key={passageProseEditorKey({
                    id: sec.id || `el-${secIdx}`,
                    bodyHtml: sec.bodyHtml || sec.bodyText || "",
                  })}
                  value={sec.bodyHtml || sec.bodyText || ""}
                  readOnly={anyBusy}
                  siteUrl={siteUrl}
                  placeholder="Write section copy..."
                  title={sec.title}
                  onTitleChange={(next) => commitElementorSection(sec.id, { title: next })}
                  titlePlaceholder={`Section ${secIdx + 1} heading`}
                  titleAriaLabel={`Section ${secIdx + 1} heading`}
                  aiActions={{
                    disabled: anyBusy,
                    onHeader: () => void handleRewriteElementorPassage(secIdx, "header"),
                    onH3: () => void handleRewriteElementorPassage(secIdx, "h3"),
                    onCopy: () => void handleRewriteElementorPassage(secIdx, "copy"),
                    onBoth: () => void handleRewriteElementorPassage(secIdx, "both"),
                    onLinks: () => void handleRewriteElementorPassage(secIdx, "links"),
                    onWikipediaLinks: handleSectionWikipediaLinks
                      ? () => void handleSectionWikipediaLinks()
                      : undefined,
                    onImage: () => void handlePlaceElementorPassageMedia(secIdx, "photo"),
                    onLocalImage: () => void handleSectionLocalImage(sec.title),
                    onVideo: () => void handlePlaceElementorPassageMedia(secIdx, "video"),
                    headerTitle: "Rewrite H2 heading",
                    h3Title: "Rewrite H3 subheadings in this section",
                    copyTitle: "Rewrite passage copy",
                    bothTitle: "Rewrite this section heading and copy",
                    linksTitle: handleSectionWikipediaLinks
                      ? "Section link options"
                      : "Redo internal links in this section",
                    wikipediaLinksTitle: "Insert Wikipedia citation",
                    imageTitle: "Section image options",
                    localImageTitle: "Local image for this section",
                    videoTitle: "Insert internal video for this section",
                  }}
                  onChange={(nextHtml) => commitElementorSection(sec.id, { bodyHtml: nextHtml })}
                />
              </StudioDocSectionShell>
            );
          })
        ) : parsedPassageDoc.sections.length > 0 ? (
          parsedPassageDoc.sections.map((sec, secIdx) => {
            const titleKey = sec.title.trim().toLowerCase();
            if (
              titleKey === "overview" ||
              titleKey === "ai overview" ||
              titleKey === "answer" ||
              titleKey === "direct answer"
            ) {
              return null;
            }
            const isHeaderRunning = rewritingPassageKey === `h2-${secIdx}:header`;
            const isH3Running = rewritingPassageKey === `h2-${secIdx}:h3`;
            const isCopyRunning = rewritingPassageKey === `h2-${secIdx}:copy`;
            const isBothRunning = rewritingPassageKey === `h2-${secIdx}:both`;
            const isLinksRunning = rewritingPassageKey === `h2-${secIdx}:links`;
            const isImageRunning = rewritingPassageKey === `h2-${secIdx}:image`;
            const isVideoRunning = rewritingPassageKey === `h2-${secIdx}:video`;
            const isPassageActive =
              isHeaderRunning ||
              isH3Running ||
              isCopyRunning ||
              isBothRunning ||
              isLinksRunning ||
              isImageRunning ||
              isVideoRunning ||
              (busy &&
                activeStepTitleKey.length > 0 &&
                titleKey === activeStepTitleKey);

            return (
              <StudioDocSectionShell
                key={`passage-${secIdx}`}
                id={`studio-sec-h2-${secIdx}`}
                ariaLabel={`H2 Section ${secIdx + 1}`}
                active={isPassageActive}
              >
                <OverviewSectionProseEditor
                  key={passageProseEditorKey(sec)}
                  value={sec.bodyHtml}
                  readOnly={anyBusy}
                  siteUrl={siteUrl}
                  placeholder="Write passage copy..."
                  title={sec.title}
                  onTitleChange={(next) => commitPassageSectionPatch(secIdx, { title: next })}
                  titlePlaceholder={`H2 Section ${secIdx + 1} heading`}
                  titleAriaLabel={`H2 Section ${secIdx + 1} heading`}
                  aiActions={{
                    disabled: anyBusy,
                    onHeader: () => void handleRewriteBlogPassage(secIdx, "header"),
                    onH3: () => void handleRewriteBlogPassage(secIdx, "h3"),
                    onCopy: () => void handleRewriteBlogPassage(secIdx, "copy"),
                    onBoth: () => void handleRewriteBlogPassage(secIdx, "both"),
                    onLinks: () => void handleRewriteBlogPassage(secIdx, "links"),
                    onWikipediaLinks: handleSectionWikipediaLinks
                      ? () => void handleSectionWikipediaLinks()
                      : undefined,
                    onImage: () => void handlePlaceBlogPassageMedia(secIdx, "photo"),
                    onLocalImage: () => void handleSectionLocalImage(sec.title),
                    onVideo: () => void handlePlaceBlogPassageMedia(secIdx, "video"),
                    headerTitle: "Rewrite this H2 heading",
                    h3Title: "Rewrite H3 subheadings in this section",
                    copyTitle: "Optimize this passage's copy in place",
                    bothTitle: "Rewrite this section heading and copy",
                    linksTitle: handleSectionWikipediaLinks
                      ? "Section link options"
                      : "Redo internal links in this section",
                    wikipediaLinksTitle: "Insert Wikipedia citation",
                    imageTitle: "Section image options",
                    localImageTitle: "Local image for this section",
                    videoTitle: "Insert internal video for this section",
                  }}
                  onChange={(nextHtml) =>
                    commitPassageSectionPatch(secIdx, { bodyHtml: nextHtml })
                  }
                />
              </StudioDocSectionShell>
            );
          })
        ) : (
          <OverviewSectionProseEditor
            value={coreArticleBodyHtml}
            readOnly={anyBusy}
            siteUrl={siteUrl}
            placeholder="Write article body..."
            className="min-h-[24rem] bg-transparent shadow-none"
            onChange={(nextCoreHtml) => commitCoreArticleBodyHtml(nextCoreHtml)}
          />
        )}
      </section>
  );
}

export type OverviewDocFaqSectionProps = Pick<
  OverviewDocSectionBlocksProps,
  "row" | "rowIndex" | "onAiFaqAll"
> &
  Pick<OverviewDocSectionState, "faqEntries" | "commitFaqEntry" | "anyBusy">;

export function OverviewDocFaqSection({
  row,
  rowIndex,
  onAiFaqAll,
  faqEntries,
  commitFaqEntry,
  anyBusy,
}: OverviewDocFaqSectionProps) {
  return (
    <>
      {/* 4. Bottom FAQ Schema Section (Only rendered when FAQs exist) */}
      {faqEntries.length > 0 ? (
        <section
          id="studio-sec-faq"
          className={cn(
            "mt-4 flex scroll-mt-6 flex-col gap-3 border-t border-zinc-200 pt-4",
            row.status === "ai-faq" && CONTENT_OPTIMIZER_ACTIVE_ROW_HIGHLIGHT_CLASS,
          )}
          aria-label="FAQ Schema Block"
        >
          <div className="flex items-center justify-between gap-2">
            <div
              className={cn(
                "flex items-center gap-2 font-semibold",
                row.status === "ai-faq"
                  ? CONTENT_OPTIMIZER_ACTIVE_ROW_TEXT_CLASS
                  : "text-zinc-900",
              )}
            >
              <CircleHelp className="h-4 w-4 text-primary" aria-hidden />
              <span>Frequently Asked Questions</span>
            </div>
            <button
              type="button"
              style={FAQ_PILL_STYLE}
              className={cn(FAQ_SOLID_PILL, anyBusy && "opacity-50")}
              disabled={anyBusy}
              onClick={() => void onAiFaqAll(rowIndex)}
              title="Regenerate FAQs"
              aria-label="Regenerate FAQs"
            >
              <Wand2 className="h-4 w-4 shrink-0" aria-hidden />
              <span>FAQs</span>
            </button>
          </div>

          <div className="flex flex-col gap-2.5">
            {faqEntries.map((item, faqIdx) => (
              <div key={faqIdx} className="group flex flex-col gap-1.5 bg-zinc-50 p-3">
                <div className="flex items-center gap-1.5">
                  <span className="w-7 shrink-0 tabular-nums text-primary">
                    Q{faqIdx + 1}
                  </span>
                  <Field
                    value={item.question}
                    onChange={(e) => commitFaqEntry(faqIdx, { question: e.target.value })}
                    placeholder="FAQ question"
                    aria-label={`FAQ ${faqIdx + 1} question`}
                    className="!bg-white !text-zinc-900"
                  />
                </div>

                <div className="flex items-start gap-1.5">
                  <span className="w-7 shrink-0 pt-1.5 tabular-nums text-muted-foreground">
                    A{faqIdx + 1}
                  </span>
                  <FaqAnswerField
                    value={item.answer}
                    onChange={(next) => commitFaqEntry(faqIdx, { answer: next })}
                    ariaLabel={`FAQ ${faqIdx + 1} answer`}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
