import { useCallback, useEffect, useRef, useState } from "react";
import {
  Copy,
  Download,
  Layers,
  Plus,
  Upload,
  X,
} from "lucide-react";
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
import { CreatorStudioSplashVisual } from "@/components/overview/studio/CreatorStudioSplashVisual";
import { cn } from "@/lib/utils";
import { Button, Field, TextareaField } from "@/ui";

const CREATOR_ACTION_PILL_CLASS =
  "inline-flex h-8 items-center gap-1.5 rounded-none bg-black px-3 text-base font-bold text-zinc-200 transition-colors hover:text-white disabled:opacity-50";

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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const composeCardRef = useRef<HTMLDivElement>(null);
  const rowInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const pendingFocusIndexRef = useRef<number | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [zoneEngaged, setZoneEngaged] = useState(false);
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

  const hasDropContent = Boolean(
    normalizedItems.some((item) => item.trim().length > 0) ||
    generalIntent.trim() ||
    loadedFileLabel,
  );
  const showDropGlass =
    isCreatorMode && !dragActive && !zoneEngaged && !hasDropContent && !fileZoneBusy;

  useEffect(() => {
    if (!showDropGlass && !verticalsOpen && zoneEngaged && pendingFocusIndexRef.current === null) {
      rowInputRefs.current[0]?.focus();
    }
  }, [showDropGlass, verticalsOpen, zoneEngaged]);

  useEffect(() => {
    const idx = pendingFocusIndexRef.current;
    if (idx === null) return;
    pendingFocusIndexRef.current = null;
    rowInputRefs.current[idx]?.focus();
  }, [effectiveBatchCount]);

  useEffect(() => {
    if (!zoneEngaged) return;
    const onPointerDown = (event: PointerEvent) => {
      if (composeCardRef.current?.contains(event.target as Node)) return;
      if (!hasDropContent) {
        setZoneEngaged(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [zoneEngaged, hasDropContent]);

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

  const handleItemChange = useCallback(
    (index: number, value: string) => {
      const next = [...normalizedItems];
      next[index] = value;
      commitItems(next);
    },
    [commitItems, normalizedItems],
  );

  const handleAddItem = useCallback(() => {
    const next = [...normalizedItems, ""];
    pendingFocusIndexRef.current = next.length - 1;
    commitItems(next);
  }, [commitItems, normalizedItems]);

  const handleRemoveItem = useCallback(
    (index: number) => {
      if (normalizedItems.length <= 1) return;
      const next = normalizedItems.filter((_, i) => i !== index);
      pendingFocusIndexRef.current = Math.max(0, index - 1);
      commitItems(next);
    },
    [commitItems, normalizedItems],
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

  return (
    <div
      className={cn(
        "flex h-full min-h-0 w-full flex-col overflow-y-auto overscroll-y-contain bg-black px-4 py-6 sm:px-8",
        isCreatorMode && "justify-center",
      )}
    >
      <div
        className={cn(
          "mx-auto flex w-full flex-col gap-4",
          isCreatorMode ? "max-w-7xl" : "max-w-5xl",
        )}
      >
        {isCreatorMode ? (
          <section className="flex w-full flex-col gap-5">
            <header className="flex flex-col items-center gap-2 text-center">
              <h1 className="text-4xl font-bold tracking-tight text-white sm:text-5xl">
                Creator Studio
              </h1>
            </header>

            <div
              ref={composeCardRef}
              className={cn(
                "relative flex w-full flex-col overflow-hidden rounded-lg bg-zinc-900/70 transition-colors",
                dragActive && "ring-2 ring-primary",
                fileZoneBusy && "opacity-50",
              )}
              onDragEnter={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!fileZoneBusy) setDragActive(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
                if (!fileZoneBusy) setDragActive(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                setDragActive(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDragActive(false);
                setZoneEngaged(true);
                if (!fileZoneBusy) routeFiles(Array.from(e.dataTransfer?.files ?? []));
              }}
            >
              <div className="relative h-[26rem] shrink-0 overflow-hidden bg-zinc-950">
                <div className="flex h-full flex-col overflow-y-auto px-4 py-4">
                  <div className="flex flex-col gap-2">
                    <ul className="flex flex-col gap-2" aria-label="Post ideas list">
                      {normalizedItems.map((item, idx) => (
                        <li
                          key={idx}
                          className="flex items-center gap-2.5 bg-zinc-900/75 px-3 py-1.5"
                        >
                          <span
                            className="inline-flex shrink-0 items-center gap-1.5 text-base font-bold tabular-nums text-zinc-300"
                            aria-hidden
                          >
                            <span className="h-2 w-2 rounded-full bg-primary" />
                            <span>{idx + 1}.</span>
                          </span>
                          <input
                            ref={(el) => {
                              rowInputRefs.current[idx] = el;
                            }}
                            type="text"
                            value={item}
                            disabled={fileZoneBusy || verticalsOpen}
                            onFocus={() => setZoneEngaged(true)}
                            onChange={(e) => handleItemChange(idx, e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && !e.shiftKey) {
                                e.preventDefault();
                                if (idx === normalizedItems.length - 1) {
                                  handleAddItem();
                                } else {
                                  rowInputRefs.current[idx + 1]?.focus();
                                }
                              }
                            }}
                            placeholder={`Post ${idx + 1} idea or topic (optional)`}
                            aria-label={`Post ${idx + 1} idea`}
                            autoComplete="off"
                            className="h-9 min-w-0 flex-1 border-0 bg-transparent text-base font-semibold text-white outline-none placeholder:font-medium placeholder:text-zinc-500 disabled:opacity-50"
                          />
                          {normalizedItems.length > 1 ? (
                            <button
                              type="button"
                              disabled={fileZoneBusy || verticalsOpen}
                              onClick={() => handleRemoveItem(idx)}
                              aria-label={`Remove post ${idx + 1}`}
                              className="inline-flex h-7 w-7 shrink-0 items-center justify-center text-zinc-400 transition-colors hover:text-white disabled:opacity-40"
                            >
                              <X className="h-4 w-4" aria-hidden />
                            </button>
                          ) : null}
                        </li>
                      ))}
                    </ul>

                    <div className="pt-1">
                      <button
                        type="button"
                        disabled={fileZoneBusy || verticalsOpen}
                        onClick={handleAddItem}
                        className="inline-flex h-9 items-center gap-1.5 rounded-none bg-black px-3 text-base font-bold text-zinc-200 transition-colors hover:text-white disabled:opacity-50"
                      >
                        <Plus className="h-4 w-4 text-primary" aria-hidden />
                        <span>Add idea</span>
                      </button>
                    </div>
                  </div>
                </div>

                <div
                  aria-hidden={!showDropGlass || verticalsOpen}
                  className={cn(
                    "absolute inset-0 flex flex-col items-center justify-center gap-6 bg-zinc-950/70 px-4 pt-6 pb-5 backdrop-blur-md transition-opacity duration-200",
                    showDropGlass && !verticalsOpen
                      ? "pointer-events-auto opacity-100"
                      : "pointer-events-none invisible opacity-0",
                  )}
                >
                  <CreatorStudioSplashVisual />
                  <span className="relative z-[1] w-full max-w-2xl text-left text-xl font-bold tracking-tight text-white">
                    {CREATOR_DROP_INSTRUCTION}
                  </span>
                  <input
                    type="text"
                    readOnly
                    tabIndex={showDropGlass && !verticalsOpen ? 0 : -1}
                    disabled={fileZoneBusy || !showDropGlass || verticalsOpen}
                    value=""
                    placeholder={CREATOR_WRITE_PLACEHOLDER}
                    aria-label={CREATOR_WRITE_PLACEHOLDER}
                    onClick={() => setZoneEngaged(true)}
                    onFocus={() => setZoneEngaged(true)}
                    className="h-10 w-full max-w-2xl cursor-text rounded-none border-0 bg-zinc-900 px-3 text-base font-semibold text-white outline-none placeholder:font-semibold placeholder:text-zinc-400"
                  />
                </div>

                {verticalBenchmark ? (
                  <div
                    className={cn(
                      "absolute inset-0 z-[3] bg-zinc-950",
                      verticalsOpen
                        ? "pointer-events-auto opacity-100"
                        : "pointer-events-none opacity-0",
                    )}
                    aria-hidden={!verticalsOpen}
                  >
                    {verticalsOpen ? (
                      <VerticalBenchmarkStudioComposeSection {...verticalBenchmark} />
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="relative z-[2] flex flex-col gap-2 bg-zinc-900/90 px-3 pb-3 pt-2">
                <div className="flex h-8 items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                    <button
                      type="button"
                      className={CREATOR_ACTION_PILL_CLASS}
                      disabled={fileZoneBusy}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload className="h-4 w-4 text-primary" aria-hidden />
                      <span>
                        {csvEnrichingTitlesUrls
                          ? "Optimizing titles & URLs"
                          : csvParsing
                            ? "Reading CSV"
                            : importParsing
                              ? "Parsing drafts"
                              : "Browse files"}
                      </span>
                    </button>
                    <a
                      href={BULK_AUTO_GENERATE_TEMPLATE_HREF}
                      download={BULK_AUTO_GENERATE_TEMPLATE_FILENAME}
                      className={CREATOR_ACTION_PILL_CLASS}
                    >
                      <Download className="h-4 w-4 text-primary" aria-hidden />
                      <span>Template</span>
                    </a>
                    {verticalBenchmark ? (
                      <button
                        type="button"
                        className={cn(
                          CREATOR_ACTION_PILL_CLASS,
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
                  </div>
                  {loadedFileLabel ? (
                    <span className="min-w-0 truncate text-base font-semibold text-zinc-300">
                      {loadedFileLabel}
                    </span>
                  ) : null}
                </div>

                <div
                  className={cn(
                    "grid w-full grid-cols-1 gap-2 sm:grid-cols-2",
                    "[&_input]:bg-zinc-800/90 [&_input]:font-semibold [&_input]:text-white",
                    "[&_input]:placeholder:font-semibold [&_input]:placeholder:text-zinc-400",
                  )}
                >
                  <Field
                    type="text"
                    placeholder="Tone, audience, or angle (optional)"
                    value={optionalPrompt}
                    onChange={(e) => onOptionalPromptChange(e.target.value)}
                    disabled={workspaceBusy}
                    autoComplete="off"
                    aria-label="Tone and audience"
                  />
                  <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-2">
                    <div className="flex h-8 items-center rounded-none bg-zinc-800/90 px-2 text-base font-semibold text-zinc-300">
                      <span>Articles in batch:</span>
                    </div>
                    <Field
                      type="number"
                      min={1}
                      step={1}
                      value={effectiveBatchCount}
                      onChange={(e) => {
                        const n = parseInt(e.target.value, 10);
                        const next = Number.isNaN(n) ? 1 : Math.max(1, n);
                        onNumberOfBlogsChange(next);
                        verticalBenchmark?.onBlogCountChange(next);
                      }}
                      disabled={workspaceBusy}
                      aria-label="Number of blogs"
                      title="Number of blogs"
                      placeholder=""
                    />
                  </div>
                </div>
              </div>
            </div>
            <input
              id="bulk-import-upload-input"
              ref={fileInputRef}
              type="file"
              multiple
              accept={`.csv,.txt,text/csv,text/plain,${BLOG_IMPORT_FILE_ACCEPT}`}
              className="hidden"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => {
                routeFiles(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
          </section>
        ) : null}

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
