import { useCallback, useState } from "react";
import { Copy, Download, Layers } from "lucide-react";
import type { StudioEditorModeId } from "@/components/keyword-research/bulk/studio-editor-modes";
import {
  BULK_AUTO_GENERATE_TEMPLATE_FILENAME,
  BULK_AUTO_GENERATE_TEMPLATE_HREF,
} from "@/lib/bulk/bulk-auto-generate-template-columns";
import { BLOG_IMPORT_FILE_ACCEPT, isBlogImportFileAccepted } from "@/lib/bulk/blog-import-parser";
import { notify } from "@/lib/app-notifications";
import {
  NOTIFY_COULD_NOT_COPY_TO_CLIPBOARD,
  NOTIFY_MARKDOWN_COPIED,
} from "@/lib/notify-messages";
import {
  VerticalBenchmarkStudioComposeSection,
  type VerticalBenchmarkStudioComposeProps,
} from "@/components/vertical-benchmark/VerticalBenchmarkStudioComposeSection";
import {
  STUDIO_ACTION_PILL_CLASS,
} from "@/components/overview/studio/StudioComposeCard";
import { StudioBatchComposer } from "@/components/overview/studio/StudioBatchComposer";
import { cn } from "@/lib/utils";
import { Button, Field, TextareaField } from "@/ui";

/** Empty-state instruction (visible line + aria). */
const CREATOR_DROP_INSTRUCTION =
  "Type an idea, or drop a CSV of topics. Word, Markdown, HTML, and text files are drafts you already wrote.";

const CREATOR_WRITE_PLACEHOLDER =
  "Type an idea, or paste a draft you already wrote.";

function sanitizePrFilename(s: string): string {
  return s.replace(/[^a-z0-9._-]+/gi, "_").slice(0, 60) || "press-release";
}

function downloadPrMarkdown(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export type BulkPromptComposePanelProps = {
  studioMode?: StudioEditorModeId;
  generalIntent: string;
  onGeneralIntentChange: (v: string) => void;
  ideaItems?: string[];
  onIdeaItemsChange?: (items: string[]) => void;
  numberOfBlogs: number;
  onNumberOfBlogsChange: (v: number) => void;
  optionalPrompt: string;
  onOptionalPromptChange: (v: string) => void;
  workspaceBusy: boolean;
  hasGeneratedChecklist: boolean;
  promptSiteContextBlocked?: boolean;
  csvFileName?: string | null;
  onPickCsvFile?: (file: File | null) => void;
  csvParsing?: boolean;
  csvEnrichingTitlesUrls?: boolean;
  importParsing?: boolean;
  importedFileName?: string | null;
  onPickImportFiles?: (files: File[]) => void;
  pressRelease?: {
    keyword: string;
    onKeywordChange: (v: string) => void;
    title: string;
    onTitleChange: (v: string) => void;
    isProcessing: boolean;
    canRun: boolean;
    onRun: () => void;
    onClear: () => void;
    resultMarkdown: string | null;
  };
  verticalBenchmark?: VerticalBenchmarkStudioComposeProps;
};

export function BulkPromptComposePanel({
  studioMode = "creator",
  generalIntent,
  onGeneralIntentChange,
  ideaItems,
  onIdeaItemsChange,
  numberOfBlogs,
  onNumberOfBlogsChange,
  optionalPrompt,
  onOptionalPromptChange,
  workspaceBusy,
  csvFileName,
  onPickCsvFile,
  csvParsing = false,
  csvEnrichingTitlesUrls = false,
  importParsing = false,
  importedFileName,
  onPickImportFiles,
  pressRelease,
  verticalBenchmark,
}: BulkPromptComposePanelProps) {
  const [verticalsOpen, setVerticalsOpen] = useState(false);
  const fileZoneBusy = workspaceBusy || csvParsing || importParsing;
  const isCreatorMode = studioMode === "creator";
  const loadedFileLabel = importedFileName || csvFileName;
  const peerCount = verticalBenchmark?.selectedSiteIds.size ?? 0;
  const peerTotal = verticalBenchmark?.rosterSites.length ?? 0;
  const effectiveBatchCount = Math.max(
    1,
    peerCount > 0 && verticalBenchmark ? verticalBenchmark.blogCount : numberOfBlogs,
  );

  const normalizedItems = Array.from({ length: effectiveBatchCount }, (_, i) => {
    if (ideaItems && i < ideaItems.length) return ideaItems[i] ?? "";
    return i === 0 ? generalIntent : "";
  });

  const commitItems = useCallback(
    (nextItems: string[]) => {
      const safe = nextItems.length > 0 ? nextItems : [""];
      if (onIdeaItemsChange) {
        onIdeaItemsChange(safe);
      } else {
        onGeneralIntentChange(safe.map((s) => s.trim()).filter(Boolean).join("; "));
      }
      if (safe.length !== effectiveBatchCount) {
        onNumberOfBlogsChange(safe.length);
        verticalBenchmark?.onBlogCountChange(safe.length);
      }
    },
    [
      effectiveBatchCount,
      onGeneralIntentChange,
      onIdeaItemsChange,
      onNumberOfBlogsChange,
      verticalBenchmark,
    ],
  );

  const routeFiles = useCallback(
    (files: File[]) => {
      if (files.length === 0) return;
      const nonEmpty = files.filter((file) => file.size > 0);
      if (nonEmpty.length < files.length) {
        notify.error("Skipped empty file(s) with 0 bytes");
      }
      if (nonEmpty.length === 0) return;
      const isCsv = (file: File) => file.name.toLowerCase().endsWith(".csv") || file.type === "text/csv";
      const csvFiles = nonEmpty.filter(isCsv);
      const drafts = nonEmpty.filter((file) => !isCsv(file) && isBlogImportFileAccepted(file));
      const other = nonEmpty.filter((f) => !isCsv(f) && !isBlogImportFileAccepted(f));
      if (other.length > 0) {
        notify.error("Unsupported file type. Use CSV, DOCX, MD, HTML, or TXT");
      }
      if (csvFiles.length > 0 && drafts.length > 0) {
        notify.error("Import one kind at a time: CSV or document files");
        return;
      }
      if (csvFiles.length > 0) {
        if (csvFiles.length > 1) {
          notify.warning(`Only the first CSV (${csvFiles[0].name}) was loaded`);
        }
        onPickCsvFile?.(csvFiles[0]);
        return;
      }
      onPickImportFiles?.(drafts);
    },
    [onPickCsvFile, onPickImportFiles],
  );

  if (isCreatorMode) {
    return (
      <StudioBatchComposer
        title="Creator Studio"
        items={normalizedItems}
        onItemsChange={commitItems}
        batchCount={effectiveBatchCount}
        onBatchCountChange={(next) => {
          onNumberOfBlogsChange(next);
          verticalBenchmark?.onBlogCountChange(next);
        }}
        busy={fileZoneBusy}
        dropInstruction={CREATOR_DROP_INSTRUCTION}
        writePlaceholder={CREATOR_WRITE_PLACEHOLDER}
        itemPlaceholder={(idx) => `Post ${idx + 1} idea or topic (optional)`}
        itemAriaLabel={(idx) => `Post ${idx + 1} idea`}
        removeItemAriaLabel={(idx) => `Remove post ${idx + 1}`}
        listAriaLabel="Post ideas list"
        addLabel="Add idea"
        batchCountLabel="Articles in batch:"
        secondaryField={{
          placeholder: "Tone, audience, or angle (optional)",
          value: optionalPrompt,
          onChange: onOptionalPromptChange,
          ariaLabel: "Tone and audience",
        }}
        browseLabel={
          csvEnrichingTitlesUrls
            ? "Optimizing titles & URLs"
            : csvParsing
              ? "Reading CSV"
              : importParsing
                ? "Parsing drafts"
                : "Browse files"
        }
        footerPills={
          <>
            <a
              href={BULK_AUTO_GENERATE_TEMPLATE_HREF}
              download={BULK_AUTO_GENERATE_TEMPLATE_FILENAME}
              className={STUDIO_ACTION_PILL_CLASS}
            >
              <Download className="h-4 w-4 text-primary" aria-hidden />
              <span>Template</span>
            </a>
            {verticalBenchmark ? (
              <button
                type="button"
                className={cn(
                  STUDIO_ACTION_PILL_CLASS,
                  verticalsOpen && "bg-primary text-black hover:text-black",
                )}
                disabled={workspaceBusy}
                aria-pressed={verticalsOpen}
                aria-label={
                  verticalsOpen
                    ? "Hide industry verticals"
                    : "Show industry verticals"
                }
                onClick={() => setVerticalsOpen((open) => !open)}
              >
                <Layers
                  className={cn("h-4 w-4", verticalsOpen ? "text-black" : "text-primary")}
                  aria-hidden
                />
                <span className="tabular-nums">
                  Industry verticals ({peerCount}/{peerTotal})
                </span>
              </button>
            ) : null}
          </>
        }
        loadedFileLabel={loadedFileLabel ?? null}
        fileAccept={`.csv,.txt,text/csv,text/plain,${BLOG_IMPORT_FILE_ACCEPT}`}
        fileInputId="bulk-import-upload-input"
        multipleFiles
        onPickFiles={routeFiles}
        overlay={
          verticalBenchmark ? (
            <VerticalBenchmarkStudioComposeSection {...verticalBenchmark} />
          ) : undefined
        }
        overlayOpen={Boolean(verticalBenchmark) && verticalsOpen}
      />
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-y-auto overscroll-y-contain bg-black px-4 py-6 sm:px-8">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
        {studioMode === "press-release" && pressRelease ? (
          <section className="flex flex-col gap-3">
            <header className="flex flex-col gap-1">
              <h1 className="text-2xl font-bold tracking-tight text-white">Press release</h1>
              <p className="text-base font-semibold text-zinc-400">
                Topic to draft, then copy or download markdown
              </p>
            </header>
            {pressRelease.resultMarkdown ? (
              <div className="flex min-h-[7.5rem] w-full flex-col overflow-y-auto rounded-none bg-ui-field p-3 font-sans text-base text-foreground">
                <pre className="whitespace-pre-wrap font-sans text-base text-white">
                  {pressRelease.resultMarkdown}
                </pre>
              </div>
            ) : (
              <TextareaField
                value={pressRelease.keyword}
                onChange={(e) => pressRelease.onKeywordChange(e.target.value)}
                disabled={pressRelease.isProcessing}
                rows={5}
                aria-label="Press release topic or announcement focus"
                placeholder="Press release topic, news angle, company milestone, or product announcement..."
              />
            )}

            <Field
              type="text"
              placeholder="Headline override (optional)"
              value={pressRelease.title}
              onChange={(e) => pressRelease.onTitleChange(e.target.value)}
              disabled={pressRelease.isProcessing}
              autoComplete="off"
              aria-label="Press release headline override"
            />

            {pressRelease.resultMarkdown ? (
              <div className="flex flex-wrap items-center gap-2">
                <>
                  <Button
                    variant="quiet"
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(pressRelease.resultMarkdown!);
                        notify.success(NOTIFY_MARKDOWN_COPIED);
                      } catch {
                        notify.error(NOTIFY_COULD_NOT_COPY_TO_CLIPBOARD);
                      }
                    }}
                  >
                    <Copy className="mr-1.5 h-4 w-4" aria-hidden />
                    Copy Markdown
                  </Button>
                  <Button
                    variant="quiet"
                    type="button"
                    onClick={() =>
                      downloadPrMarkdown(
                        `press-release_${sanitizePrFilename(pressRelease.keyword.trim() || "release")}.md`,
                        pressRelease.resultMarkdown!,
                      )
                    }
                  >
                    <Download className="mr-1.5 h-4 w-4" aria-hidden />
                    Download .md
                  </Button>
                </>
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </div>
  );
}
