import { useMemo, useState } from "react";
import { notifyHeaderError } from "@/lib/app-notifications";
import { stitchHarnessSections } from "@/lib/bulk/bulk-harness-outline";
import {
  patchElementorSectionInJson,
  sectionOutlineFromJson,
} from "@/lib/elementor-page-content/apply-elementor-section-copy";
import { elementorSectionHeadersFromCachedRow } from "@/lib/elementor-page-content/elementor-section-headers-from-cache";
import { normalizeSectionProseHtml, prosePlainText } from "@/lib/elementor-page-content/extract-text-editor-prose";
import { ensureCommunicationLinksInHtml } from "@/lib/content-generation/nap-audit";
import { optWandSplashKindFromMode } from "@/components/overview/studio/opt-wand-splash-kinds";
import { parseFaqEntries, serializeFaqEntriesPlain } from "@/lib/faq-entries";
import {
  appendFaqSectionToPostHtml,
  stripTrailingFaqSection,
} from "@/lib/overview/overview-blog-faq-append";
import { extractAllSectionLinkRowsFromHtml } from "@/lib/overview/overview-blog-links-extract";
import {
  extractAnswerSectionHtml,
  extractOverviewSectionHtml,
  stripLeadingAnswerSection,
  stripLeadingOverviewSection,
} from "@/lib/overview/overview-blog-overview-prepend";
import {
  allocateUniquePassageAnchorId,
  rewriteBlogPassageSection,
  splitHtmlBodyIntoH2PassageSections,
  stitchHtmlBodyFromH2PassageSections,
  type PassageRewriteMode,
} from "@/lib/overview/overview-blog-passage-sections";
import {
  recordOverviewStudioRevision,
  recordOverviewStudioTextRevision,
} from "@/lib/overview/record-overview-studio-revision";
import { extractIllustrativeSectionHtml } from "@/lib/overview/overview-blog-scenario-section";
import { isWikipediaHref } from "@/lib/overview/overview-blog-wikipedia-link-insert";
import { extractFaqFromPostHtml } from "@/lib/overview/overview-row-scrape";
import { wrapOverviewSectionHtml } from "@/lib/overview/wrap-overview-section-html";
import {
  placeHunterDouglasSectionMedia,
  prependSectionMediaMarkup,
  type PlaceSectionMediaKind,
} from "@/lib/hunter-douglas-sitemap/hunter-douglas-sitemap-api";
import type { OverviewDocSectionBlocksProps } from "./overview-doc-section-block-types";

export function useOverviewDocSectionBlocks({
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
  const activeStepTitleKey = activeOptimizingSectionTitle?.trim().toLowerCase() ?? "";
  const [rewritingPassageKey, setRewritingPassageKey] = useState<string | null>(null);

  const isPagesSource = sitemapSource === "pages" || isElementorRow;
  const isSapSource = sitemapSource === "sap";

  const answerHtml = useMemo(() => extractAnswerSectionHtml(bodyHtml), [bodyHtml]);
  const overviewHtml = useMemo(() => extractOverviewSectionHtml(bodyHtml), [bodyHtml]);
  const scenarioHtml = useMemo(() => extractIllustrativeSectionHtml(bodyHtml), [bodyHtml]);
  const coreArticleBodyHtml = useMemo(
    () =>
      stripTrailingFaqSection(
        stripLeadingOverviewSection(stripLeadingAnswerSection(bodyHtml)),
      ),
    [bodyHtml],
  );
  const trailingFaqBlockHtml = useMemo(() => {
    const withoutLead = stripLeadingOverviewSection(stripLeadingAnswerSection(bodyHtml));
    const withoutFaq = stripTrailingFaqSection(withoutLead);
    if (!withoutLead.trim() || withoutFaq.length >= withoutLead.length) return "";
    return withoutLead.slice(withoutFaq.length).trim();
  }, [bodyHtml]);

  const parsedPassageDoc = useMemo(
    () => splitHtmlBodyIntoH2PassageSections(coreArticleBodyHtml),
    [coreArticleBodyHtml],
  );

  const elementorSections = useMemo(
    () =>
      elementorSectionHeadersFromCachedRow({
        ...row,
        postContent: row.postContent?.trim() || bodyHtml || row.postContent,
      }).filter((sec) => {
        const key = (sec.title ?? "").trim().toLowerCase();
        return (
          key !== "faq" &&
          key !== "frequently asked questions" &&
          key !== "answer" &&
          key !== "direct answer" &&
          key !== "overview" &&
          key !== "ai overview"
        );
      }),
    [row, bodyHtml],
  );
  const extractedLinks = useMemo(
    () => extractAllSectionLinkRowsFromHtml(bodyHtml),
    [bodyHtml],
  );
  const internalLinks = useMemo(
    () => extractedLinks.filter((l) => !isWikipediaHref(l.href)),
    [extractedLinks],
  );
  const wikiLinks = useMemo(
    () => extractedLinks.filter((l) => isWikipediaHref(l.href)),
    [extractedLinks],
  );
  const faqEntries = useMemo(() => {
    const fromRow = parseFaqEntries(row.faq);
    if (fromRow.length > 0) return fromRow;
    const fromHtml = extractFaqFromPostHtml(bodyHtml);
    return fromHtml ? parseFaqEntries(fromHtml) : [];
  }, [row.faq, bodyHtml]);

  const commitCoreArticleBodyHtml = (nextCoreHtml: string, nextH2Titles?: string[]) => {
    const stitched = stitchHarnessSections(
      [answerHtml, overviewHtml, nextCoreHtml, trailingFaqBlockHtml].filter((part) =>
        Boolean(part?.trim()),
      ),
    );
    onUpdateRow(rowIndex, {
      postContentOptimized: stitched,
      postContent: stitched,
      ...(nextH2Titles ? { blogH2List: nextH2Titles } : {}),
    });
  };

  const commitAnswerHtml = (nextAnswerHtml: string) => {
    const normalized = ensureCommunicationLinksInHtml(normalizeSectionProseHtml(nextAnswerHtml));
    const stitched = stitchHarnessSections(
      [normalized, overviewHtml, coreArticleBodyHtml, trailingFaqBlockHtml].filter((part) =>
        Boolean(part?.trim()),
      ),
    );
    onUpdateRow(rowIndex, {
      postContentOptimized: stitched,
      postContent: stitched,
    });
  };

  const commitOverviewHtml = (nextOverviewHtml: string) => {
    const normalized = ensureCommunicationLinksInHtml(normalizeSectionProseHtml(nextOverviewHtml));
    const stitched = stitchHarnessSections(
      [answerHtml, normalized, coreArticleBodyHtml, trailingFaqBlockHtml].filter((part) =>
        Boolean(part?.trim()),
      ),
    );
    onUpdateRow(rowIndex, {
      postContentOptimized: stitched,
      postContent: stitched,
    });
  };

  const commitPassageSectionPatch = (
    sectionIdx: number,
    patch: { title?: string; bodyHtml?: string },
  ) => {
    const usedIds = new Set(
      parsedPassageDoc.sections
        .filter((_, idx) => idx !== sectionIdx)
        .map((s) => s.id)
        .filter(Boolean),
    );
    const nextSections = parsedPassageDoc.sections.map((sec, idx) => {
      if (idx !== sectionIdx) return sec;
      const nextTitle = patch.title ?? sec.title;
      const nextId =
        patch.title != null
          ? allocateUniquePassageAnchorId(nextTitle, usedIds)
          : sec.id;
      return {
        ...sec,
        id: nextId,
        h2OpenTag: patch.title != null ? `<h2 id="${nextId}">` : sec.h2OpenTag,
        title: nextTitle,
        bodyHtml:
          patch.bodyHtml != null
            ? ensureCommunicationLinksInHtml(normalizeSectionProseHtml(patch.bodyHtml))
            : sec.bodyHtml,
      };
    });
    const nextCore = stitchHtmlBodyFromH2PassageSections({
      leadingHtml: parsedPassageDoc.leadingHtml,
      sections: nextSections,
    });
    commitCoreArticleBodyHtml(
      nextCore,
      nextSections.map((s) => s.title).filter(Boolean),
    );
  };

  const passageProseEditorKey = (sec: { id: string; bodyHtml: string }) => {
    const plain = prosePlainText(sec.bodyHtml);
    return `${sec.id}-${plain.length}-${plain.slice(0, 48)}`;
  };

  const handleRewriteBlogPassage = async (
    sectionIdx: number,
    mode: PassageRewriteMode,
  ) => {
    const target = parsedPassageDoc.sections[sectionIdx];
    if (!target) return;
    const beforeBody = target.bodyHtml;
    const beforeTitle = target.title;
    const key = `h2-${sectionIdx}:${mode}`;
    const total = parsedPassageDoc.sections.length;
    const modeLabel =
      mode === "header"
        ? "H2"
        : mode === "h3"
          ? "H3"
          : mode === "copy"
            ? "Copy"
            : mode === "links"
              ? "Links"
              : "Section";
    setRewritingPassageKey(key);
    onPassageStatusChange?.({
      label: `${modeLabel}: ${target.title || `Section ${sectionIdx + 1}`}`,
      current: sectionIdx + 1,
      total,
      visual: optWandSplashKindFromMode(mode),
    });
    try {
      const siblingTitles = parsedPassageDoc.sections
        .filter((_, idx) => idx !== sectionIdx)
        .map((s) => s.title);
      const res = await rewriteBlogPassageSection({
        mode,
        section: target,
        siblingTitles,
        articleTitle: row.aiTitle?.trim() || row.title || "",
        focusKeyword: row.focusKeyword?.trim() || "",
        seoResearchBrief: row.seoResearch,
        siteId,
        siteUrl,
        pageUrl: row.url,
        businessName,
      });
      const manualStep =
        mode === "header"
          ? "Manual: H2"
          : mode === "h3"
            ? "Manual: H3"
            : mode === "copy"
              ? "Manual: Copy"
              : mode === "links"
                ? "Manual: Links"
                : "Manual: H2 + copy";
      if (mode === "header") {
        recordOverviewStudioTextRevision({
          pageUrl: row.url,
          stepLabel: manualStep,
          sectionTitle: beforeTitle,
          beforeText: beforeTitle,
          afterText: (res.title ?? beforeTitle).trim(),
        });
      } else {
        const afterHtml = normalizeSectionProseHtml(res.bodyHtml ?? beforeBody);
        recordOverviewStudioRevision({
          pageUrl: row.url,
          stepLabel: manualStep,
          sectionTitle: (res.title ?? beforeTitle).trim() || undefined,
          beforeHtml: beforeBody,
          afterHtml,
        });
      }
      commitPassageSectionPatch(sectionIdx, res);
    } catch (err) {
      notifyHeaderError(
        "Passage rewrite failed",
        err instanceof Error ? err.message : "Could not rewrite section.",
      );
    } finally {
      setRewritingPassageKey(null);
      onPassageStatusChange?.(null);
    }
  };

  const commitElementorSection = (
    sectionId: string,
    patch: { title?: string; bodyHtml?: string },
  ) => {
    if (!sectionId) return;
    const raw = row.elementorDataJson?.trim();
    if (raw) {
      const normalizedPatch =
        patch.bodyHtml != null
          ? {
              ...patch,
              bodyHtml: ensureCommunicationLinksInHtml(normalizeSectionProseHtml(patch.bodyHtml)),
            }
          : patch;
      const nextJson = patchElementorSectionInJson(raw, sectionId, normalizedPatch);
      const headers = sectionOutlineFromJson(nextJson);
      onUpdateRow(rowIndex, {
        elementorDataJson: nextJson,
        elementorSectionHeaders: headers,
        blogH2List: headers.map((s) => s.title).filter((t) => Boolean(t?.trim())),
      });
      return;
    }

    const nextHeaders = elementorSections.map((sec) => {
      if (sec.id !== sectionId) return sec;
      const nextBodyHtml =
        patch.bodyHtml != null
          ? ensureCommunicationLinksInHtml(normalizeSectionProseHtml(patch.bodyHtml))
          : sec.bodyHtml;
      return {
        ...sec,
        title: patch.title ?? sec.title,
        bodyHtml: nextBodyHtml,
        bodyText: patch.bodyHtml != null ? prosePlainText(nextBodyHtml) : sec.bodyText,
      };
    });
    onUpdateRow(rowIndex, {
      elementorSectionHeaders: nextHeaders,
      blogH2List: nextHeaders.map((s) => s.title).filter((t) => Boolean(t?.trim())),
    });
  };

  const handleRewriteElementorPassage = async (
    sectionIdx: number,
    mode: PassageRewriteMode,
  ) => {
    const target = elementorSections[sectionIdx];
    if (!target) return;
    if (row.elementorDataJson?.trim()) {
      if (mode === "header" && onAiElementorSectionHeader) {
        await onAiElementorSectionHeader(rowIndex, target.id);
        return;
      }
      if (mode === "copy" && onAiElementorSectionContent) {
        await onAiElementorSectionContent(rowIndex, target.id);
        return;
      }
      if (mode === "both" && onAiElementorSection) {
        await onAiElementorSection(rowIndex, target.id);
        return;
      }
    }

    const key = `${target.id}:${mode}`;
    const total = elementorSections.length;
    const modeLabel =
      mode === "header"
        ? "H2"
        : mode === "h3"
          ? "H3"
          : mode === "copy"
            ? "Copy"
            : mode === "links"
              ? "Links"
              : "Section";
    setRewritingPassageKey(key);
    onPassageStatusChange?.({
      label: `${modeLabel}: ${target.title || `Section ${sectionIdx + 1}`}`,
      current: sectionIdx + 1,
      total,
      visual: optWandSplashKindFromMode(mode),
    });
    const elBeforeBody = (target.bodyHtml || target.bodyText || "").trim();
    const elBeforeTitle = target.title;
    try {
      const siblingTitles = elementorSections
        .filter((_, idx) => idx !== sectionIdx)
        .map((s) => s.title);
      const res = await rewriteBlogPassageSection({
        mode,
        section: {
          id: target.id || `el-sec-${sectionIdx}`,
          index: sectionIdx,
          h2OpenTag: "<h2>",
          title: target.title,
          bodyHtml: elBeforeBody,
        },
        siblingTitles,
        articleTitle: row.aiTitle?.trim() || row.title || "",
        focusKeyword: row.focusKeyword?.trim() || "",
        seoResearchBrief: row.seoResearch,
        siteId,
        siteUrl,
        pageUrl: row.url,
        businessName,
      });
      const manualStep =
        mode === "header"
          ? "Manual: H2"
          : mode === "h3"
            ? "Manual: H3"
            : mode === "copy"
              ? "Manual: Copy"
              : mode === "links"
                ? "Manual: Links"
                : "Manual: H2 + copy";
      if (mode === "header") {
        recordOverviewStudioTextRevision({
          pageUrl: row.url,
          stepLabel: manualStep,
          sectionTitle: elBeforeTitle,
          beforeText: elBeforeTitle,
          afterText: (res.title ?? elBeforeTitle).trim(),
        });
      } else {
        const afterHtml = normalizeSectionProseHtml(res.bodyHtml ?? elBeforeBody);
        recordOverviewStudioRevision({
          pageUrl: row.url,
          stepLabel: manualStep,
          sectionTitle: (res.title ?? elBeforeTitle).trim() || undefined,
          beforeHtml: elBeforeBody,
          afterHtml,
        });
      }
      commitElementorSection(target.id, res);
    } catch (err) {
      notifyHeaderError(
        "Section rewrite failed",
        err instanceof Error ? err.message : "Could not rewrite section.",
      );
    } finally {
      setRewritingPassageKey(null);
      onPassageStatusChange?.(null);
    }
  };

  const commitFaqEntry = (faqIdx: number, patch: { question?: string; answer?: string }) => {
    const next = faqEntries.map((item, i) =>
      i === faqIdx
        ? {
            question: patch.question ?? item.question,
            answer: patch.answer ?? item.answer,
          }
        : item,
    );
    const updatedFaqHtml = bodyHtml.trim()
      ? appendFaqSectionToPostHtml({
          sourceHtml: bodyHtml,
          entries: next,
          introParagraph: "",
        })?.html
      : undefined;
    onUpdateRow(rowIndex, {
      faq: serializeFaqEntriesPlain(next),
      ...(updatedFaqHtml ? { postContentOptimized: updatedFaqHtml } : {}),
    });
  };

  const placeSectionMedia = async (opts: {
    key: string;
    kind: PlaceSectionMediaKind;
    sectionTitle: string;
    sectionHtml: string;
    commitBody: (nextBodyHtml: string) => void;
  }) => {
    if (!site) {
      notifyHeaderError("Media place failed", "Connect a site before placing Image or Video.");
      return;
    }
    const label = opts.kind === "photo" ? "Image" : "Video";
    setRewritingPassageKey(opts.key);
    onPassageStatusChange?.({
      label: `${label}: ${opts.sectionTitle.trim() || "section"}`,
      current: 1,
      total: 1,
      visual: optWandSplashKindFromMode(opts.kind),
    });
    try {
      const res = await placeHunterDouglasSectionMedia({
        site,
        kind: opts.kind,
        sectionTitle: opts.sectionTitle,
        sectionHtml: opts.sectionHtml,
        focusKeyword: row.focusKeyword?.trim() || "",
        articleTitle: row.aiTitle?.trim() || row.title || "",
      });
      if (!res.ok || !res.markup?.trim()) {
        throw new Error(res.error || `Could not place ${label.toLowerCase()}.`);
      }
      const before = opts.sectionHtml;
      const after = prependSectionMediaMarkup(before, res.markup);
      recordOverviewStudioRevision({
        pageUrl: row.url,
        stepLabel: `Manual: ${label}`,
        sectionTitle: opts.sectionTitle,
        beforeHtml: before,
        afterHtml: after,
      });
      opts.commitBody(after);
    } catch (err) {
      notifyHeaderError(
        `${label} place failed`,
        err instanceof Error ? err.message : `Could not place ${label.toLowerCase()}.`,
      );
    } finally {
      setRewritingPassageKey(null);
      onPassageStatusChange?.(null);
    }
  };

  const handleSectionLocalImage = async (sectionTitle: string) => {
    const heading = sectionTitle.trim();
    if (!heading) return;
    setRewritingPassageKey(`local-image:${heading}`);
    onPassageStatusChange?.({
      label: `Local image: ${heading}`,
      current: 1,
      total: 1,
      visual: "local-image",
    });
    try {
      await onAiInContentImage(rowIndex, { forcedSectionHeader: heading });
    } finally {
      setRewritingPassageKey(null);
      onPassageStatusChange?.(null);
    }
  };

  /** Entity (SAP) sitemap only: row-level Wikipedia citation insert. */
  const handleSectionWikipediaLinks = async () => {
    if (!isSapSource) return;
    setRewritingPassageKey("wikipedia-links");
    onPassageStatusChange?.({
      label: "Wikipedia links",
      current: 1,
      total: 1,
      visual: "wikipedia",
    });
    try {
      await onAiWikipediaLink(rowIndex);
    } finally {
      setRewritingPassageKey(null);
      onPassageStatusChange?.(null);
    }
  };

  const handlePlaceBlogPassageMedia = async (secIdx: number, kind: PlaceSectionMediaKind) => {
    const sec = parsedPassageDoc.sections[secIdx];
    if (!sec) return;
    await placeSectionMedia({
      key: `h2-${secIdx}:${kind === "photo" ? "image" : "video"}`,
      kind,
      sectionTitle: sec.title,
      sectionHtml: sec.bodyHtml,
      commitBody: (next) => commitPassageSectionPatch(secIdx, { bodyHtml: next }),
    });
  };

  const handlePlaceElementorPassageMedia = async (secIdx: number, kind: PlaceSectionMediaKind) => {
    const sec = elementorSections[secIdx];
    if (!sec) return;
    const body = sec.bodyHtml || sec.bodyText || "";
    await placeSectionMedia({
      key: `${sec.id}:${kind === "photo" ? "image" : "video"}`,
      kind,
      sectionTitle: sec.title,
      sectionHtml: body,
      commitBody: (next) => commitElementorSection(sec.id, { bodyHtml: next }),
    });
  };

  const handlePlaceLeadMedia = async (
    lead: "answer" | "overview",
    kind: PlaceSectionMediaKind,
  ) => {
    const sourceHtml = (lead === "answer" ? answerHtml : overviewHtml).trim();
    if (!sourceHtml) return;
    const floMatch = sourceHtml.match(
      /^<div\b[^>]*class=["']flo-overview["'][^>]*>([\s\S]*)<\/div>\s*$/i,
    );
    const inner = floMatch ? floMatch[1].trim() : sourceHtml;
    const titleMatch = inner.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
    const title =
      titleMatch?.[1]?.replace(/<[^>]+>/g, "").trim() ||
      (lead === "answer" ? "Answer" : "Overview");
    const body = inner.replace(/<h2[^>]*>[\s\S]*?<\/h2>/i, "").trim();
    await placeSectionMedia({
      key: `lead-${lead}:${kind === "photo" ? "image" : "video"}`,
      kind,
      sectionTitle: title,
      sectionHtml: body,
      commitBody: (nextBody) => {
        const openAttrs = inner.match(/<h2([^>]*)>/i)?.[1] ?? "";
        const stitched = `<h2${openAttrs}>${title}</h2>\n${nextBody}`;
        if (lead === "answer") {
          commitAnswerHtml(stitched);
        } else {
          commitOverviewHtml(wrapOverviewSectionHtml(stitched));
        }
      },
    });
  };

  const rewriteLeadPassageMode = async (
    kind: "answer" | "overview",
    mode: "links" | "h3",
  ) => {
    const sourceHtml = (kind === "answer" ? answerHtml : overviewHtml).trim();
    if (!sourceHtml) return;
    const floMatch = sourceHtml.match(
      /^<div\b[^>]*class=["']flo-overview["'][^>]*>([\s\S]*)<\/div>\s*$/i,
    );
    const inner = floMatch ? floMatch[1].trim() : sourceHtml;
    const titleMatch = inner.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
    const title =
      titleMatch?.[1]?.replace(/<[^>]+>/g, "").trim() ||
      (kind === "answer" ? "Answer" : "Overview");
    const bodyHtml = inner.replace(/<h2[^>]*>[\s\S]*?<\/h2>/i, "").trim();
    const h2Open = inner.match(/<h2([^>]*)>/i)?.[0] ?? "<h2>";
    const modeLabel = mode === "h3" ? "H3" : "Links";
    const key = `lead-${kind}:${mode}`;
    setRewritingPassageKey(key);
    onPassageStatusChange?.({
      label: `${modeLabel}: ${title}`,
      current: 1,
      total: 1,
      visual: optWandSplashKindFromMode(mode),
    });
    try {
      const siblingTitles = parsedPassageDoc.sections.map((s) => s.title);
      const res = await rewriteBlogPassageSection({
        mode,
        section: {
          id: `lead-${kind}`,
          index: 0,
          h2OpenTag: h2Open.startsWith("<h2") ? h2Open : "<h2>",
          title,
          bodyHtml,
        },
        siblingTitles,
        articleTitle: row.aiTitle?.trim() || row.title || "",
        focusKeyword: row.focusKeyword?.trim() || "",
        seoResearchBrief: row.seoResearch,
        siteId,
        siteUrl,
        pageUrl: row.url,
        businessName,
      });
      const nextBody = normalizeSectionProseHtml(res.bodyHtml ?? bodyHtml);
      const openAttrs = inner.match(/<h2([^>]*)>/i)?.[1] ?? "";
      const stitched = `<h2${openAttrs}>${title}</h2>\n${nextBody}`;
      recordOverviewStudioRevision({
        pageUrl: row.url,
        stepLabel: `Manual: ${modeLabel}`,
        sectionTitle: title,
        beforeHtml: bodyHtml,
        afterHtml: nextBody,
      });
      if (kind === "answer") {
        commitAnswerHtml(stitched);
      } else {
        commitOverviewHtml(wrapOverviewSectionHtml(stitched));
      }
    } catch (err) {
      notifyHeaderError(
        `${modeLabel} rewrite failed`,
        err instanceof Error
          ? err.message
          : mode === "h3"
            ? "Could not rewrite H3 subheadings."
            : "Could not redo section links.",
      );
    } finally {
      setRewritingPassageKey(null);
      onPassageStatusChange?.(null);
    }
  };

  const handleRewriteLeadLinks = async (kind: "answer" | "overview") => {
    await rewriteLeadPassageMode(kind, "links");
  };

  const handleRewriteLeadH3 = async (kind: "answer" | "overview") => {
    await rewriteLeadPassageMode(kind, "h3");
  };

  const anyBusy = busy || rewritingPassageKey !== null;
  return {
    activeStepTitleKey, rewritingPassageKey, isPagesSource, isSapSource,
    answerHtml, overviewHtml, scenarioHtml, coreArticleBodyHtml, trailingFaqBlockHtml, parsedPassageDoc,
    elementorSections, extractedLinks, internalLinks, wikiLinks, faqEntries, commitCoreArticleBodyHtml,
    commitAnswerHtml, commitOverviewHtml,
    commitPassageSectionPatch, passageProseEditorKey, handleRewriteBlogPassage, commitElementorSection, handleRewriteElementorPassage,
    handlePlaceBlogPassageMedia, handlePlaceElementorPassageMedia, handlePlaceLeadMedia,
    handleSectionLocalImage, handleSectionWikipediaLinks, handleRewriteLeadLinks, handleRewriteLeadH3, commitFaqEntry, anyBusy,
  };
}
