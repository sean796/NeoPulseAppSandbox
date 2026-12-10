import React, { useCallback, useEffect, useRef, useState } from "react";
import { notify } from "@/lib/app-notifications";
import { NOTIFY_ENABLE_THIS_WORDPRESS_SITE_TO_ADD_MASTER, NOTIFY_OPENROUTER_API_KEY_IS_REQUIRED_SET_IT_IN, notifyAddedXFileSAsNestedTriples, notifyExtractingNestedTriplesFromX, notifyXDocIsNotSupportedSaveAsDocxOrT, notifyXHadNoExtractableText, notifyXSummaryWasEmptyTryAgainOrUseAD, notifyXUseTxtMdDocxOrPdf, notifyXX } from "@/lib/notify-messages";
import { FileText, Trash2, Upload, ChevronDown, ChevronUp, Download } from "lucide-react";
import {
  setMasterInstructions,
  loadMasterInstructionsFromCloud,
  invalidateMasterInstructionsCache,
  type MasterInstructionSource,
} from "@/lib/master-instructions-storage";
import { NEO_PULSE_MASTER_INSTRUCTIONS_CHANGED_EVENT, GBP_ADDRESS_MASTER_RULES_FILENAME } from "@/lib/master-rules-gbp-address-import";
import {
  extractTextFromInstructionFile,
  isInstructionFileAccepted,
} from "@/lib/master-instructions-file-parser";
import {
  deriveInstructionDocumentName,
  isGenericInstructionFilename,
  shouldStoreInstructionVerbatim,
  summarizeInstructionDocumentForMasterPrompt,
} from "@/lib/master-instructions-openrouter-summarize";
import { loadApiKey } from "@/lib/api";

import { Button, FileInput, RowButton, Progress } from "@/ui";
import { MasterRulesFilesDialog } from "./MasterRulesFilesDialog";
import { PROPERTIES_OVERVIEW_PANEL_TITLE_CLASS } from "./wordpress-properties-surfaces";
import {
  SETTINGS_STUDIO_DESC_CLASS,
  SETTINGS_STUDIO_SUBPANEL_CLASS,
} from "@/components/manager/settings/settings-studio-surfaces";

const COPY = "font-sans text-base text-white";
const MANUAL_RULES_FILE = "master-rules.md";

function addedRuleCards(source: MasterInstructionSource): { id: string; title: string; body: string }[] {
  const chunks = source.content
    .split(/\n(?=\[)/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (chunks.length === 0) return [];
  return chunks.map((chunk, index) => {
    const lines = chunk.split("\n");
    const headingMatch = lines[0]?.match(/^\[(.+)\]$/);
    const title = headingMatch?.[1]?.trim() || source.name;
    const bodyLines = headingMatch ? lines.slice(1) : lines;
    const body = bodyLines
      .map((line) => {
        const tab = line.indexOf("\t");
        if (tab < 0) return line.trim();
        const label = line.slice(0, tab).replace(/_/g, " ");
        return `${label}: ${line.slice(tab + 1).trim()}`;
      })
      .filter(Boolean)
      .join("\n");
    return { id: `${source.name}:${index}`, title, body };
  });
}

function isGbpAddressJsonKind(kind: MasterInstructionSource["kind"]): boolean {
  return kind === "gbp-address-json";
}

function summaryDownloadFilename(
  sourceName: string,
  kind?: MasterInstructionSource["kind"]
): string {
  const base = sourceName
    .replace(/\.[^/.]+$/i, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .slice(0, 80);
  const suffix =
    kind === "semantic-triples" ? "master-rules-nested-triples" : "master-rules-summary";
  return `${base || "instructions"}-${suffix}.txt`;
}

function downloadStoredText(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

interface MasterInstructionsSectionProps {
  siteId: string;
  siteUrl?: string;
  siteName?: string;
  disabled?: boolean;
  /** `dropdown` fits the property screen: header icon, fixed drop zone, file list in a dialog. */
  layout?: "page" | "dropdown";
  /** When layout is dropdown, pencil turns on add/remove. */
  editing?: boolean;
}

export const MasterInstructionsSection: React.FC<MasterInstructionsSectionProps> = ({
  siteId,
  siteUrl = "",
  siteName = "",
  disabled = false,
  layout = "page",
  editing = false,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const [sources, setSources] = useState<MasterInstructionSource[]>([]);
  const [manualText, setManualText] = useState("");
  const manualEditorRef = useRef<HTMLTextAreaElement>(null);
  const manualDirtyRef = useRef(false);
  const manualLoadedRef = useRef(false);
  const pendingManualSaveRef = useRef<string | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [summarizingPhase, setSummarizingPhase] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  /** 0 = idle; 1–99 = in progress; 100 = complete flash */
  const [progressValue, setProgressValue] = useState(0);

  useEffect(() => {
    let cancelled = false;
    invalidateMasterInstructionsCache(siteId);
    void (async () => {
      try {
        const payload = await loadMasterInstructionsFromCloud(siteId, { siteUrl, siteName });
        if (cancelled) return;
        manualLoadedRef.current = true;
        setSources(payload.sources);
        const pending = pendingManualSaveRef.current;
        if (pending !== null) {
          pendingManualSaveRef.current = null;
          const others = payload.sources.filter((s) => s.name !== "master-rules.md");
          const trimmed = pending.trim();
          const next: MasterInstructionSource[] = trimmed
            ? [...others, { name: "master-rules.md", content: trimmed, uploadedAt: Date.now() }]
            : others;
          setManualText(pending);
          const saved = await persist(next);
          manualDirtyRef.current = !saved;
          return;
        }
        if (!manualDirtyRef.current && document.activeElement !== manualEditorRef.current) {
          const manual = payload.sources.find((s) => s.name === "master-rules.md");
          setManualText(manual?.content ?? "");
        }
      } catch (e) {
        if (!cancelled) {
          manualLoadedRef.current = true;
          notify.error(e instanceof Error ? e.message : "Could not load master instructions");
          setSources([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [siteId, siteName, siteUrl]);

  useEffect(() => {
    const reload = (e: Event) => {
      const detail = (e as CustomEvent<{ siteId?: string }>).detail;
      if (detail?.siteId && detail.siteId !== siteId) return;
      invalidateMasterInstructionsCache(siteId);
      void loadMasterInstructionsFromCloud(siteId, { siteUrl, siteName }).then((payload) => {
        setSources(payload.sources);
      });
    };
    window.addEventListener(NEO_PULSE_MASTER_INSTRUCTIONS_CHANGED_EVENT, reload);
    return () => window.removeEventListener(NEO_PULSE_MASTER_INSTRUCTIONS_CHANGED_EVENT, reload);
  }, [siteId, siteName, siteUrl]);

  const persist = useCallback(
    async (next: MasterInstructionSource[]): Promise<boolean> => {
      setSources(next);
      try {
        await setMasterInstructions(siteId, { sources: next });
        const { notifyMasterInstructionsChanged } = await import("@/lib/master-rules-gbp-address-import");
        notifyMasterInstructionsChanged(siteId);
        return true;
      } catch (e) {
        notify.error(e instanceof Error ? e.message : "Could not save master instructions");
        try {
          const p = await loadMasterInstructionsFromCloud(siteId, { siteUrl, siteName });
          setSources(p.sources);
        } catch {
          /* ignore */
        }
        return false;
      }
    },
    [siteId, siteName, siteUrl],
  );

  const processInstructionFiles = useCallback(
    async (files: File[]) => {
      
      if (!files.length || disabled) return;

      if (!loadApiKey()?.trim()) {
                notify.error(NOTIFY_OPENROUTER_API_KEY_IS_REQUIRED_SET_IT_IN);
        return;
      }

      const total = files.length;
      setBusy(true);
      setSummarizingPhase(false);
      setProgressValue(5);
      try {
        const added: MasterInstructionSource[] = [];
        for (let fi = 0; fi < files.length; fi++) {
          const file = files[fi]!;
          const sliceBase = total > 0 ? (fi / total) * 100 : 0;
          const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
          if (ext === "doc") {
            notify.error(notifyXDocIsNotSupportedSaveAsDocxOrT(file.name));
            continue;
          }
          if (!isInstructionFileAccepted(file)) {
                        notify.error(notifyXUseTxtMdDocxOrPdf(file.name));
            continue;
          }
          try {
            setSummarizingPhase(false);
            setProgressValue(Math.min(99, sliceBase + 15));
            const text = await extractTextFromInstructionFile(file);
                        if (!text.trim()) {
              notify.warning(notifyXHadNoExtractableText(file.name));
              continue;
            }
            setSummarizingPhase(true);
            setProgressValue(Math.min(99, sliceBase + 40));
            const verbatim = shouldStoreInstructionVerbatim(text);
            const shouldDeriveName = isGenericInstructionFilename(file.name);

            let content: string;
            let derivedName: string | null = null;

            if (verbatim) {
              content = text.trim();
              if (shouldDeriveName) {
                derivedName = await deriveInstructionDocumentName(text, { siteId, fileName: file.name });
              }
            } else {
              notify.info(notifyExtractingNestedTriplesFromX(file.name), { duration: 6_000 });
              const [summary, name] = await Promise.all([
                summarizeInstructionDocumentForMasterPrompt(text, {
                  siteId,
                  fileName: file.name,
                }),
                shouldDeriveName
                  ? deriveInstructionDocumentName(text, { siteId, fileName: file.name })
                  : Promise.resolve(null),
              ]);
              content = summary;
              derivedName = name;
            }

            setSummarizingPhase(false);
            setProgressValue(Math.min(99, sliceBase + 90));
            if (!content.trim()) {
              notify.error(notifyXSummaryWasEmptyTryAgainOrUseAD(file.name));
              continue;
            }
            added.push({
              name: derivedName ?? file.name,
              content,
              uploadedAt: Date.now(),
              ...(verbatim ? {} : { kind: "semantic-triples" as const, originalExtractedChars: text.length }),
            });
          } catch (err) {
            setSummarizingPhase(false);
                        notify.error(
              `${file.name}: ${err instanceof Error ? err.message : "Could not read or summarize file"}`
            );
          }
        }
        if (added.length) {
          setSources((prev) => {
            const next = [...prev, ...added];
            void persist(next);
            return next;
          });
          notify.success(notifyAddedXFileSAsNestedTriples(added.length));
          setProgressValue(100);
        }
      } finally {
        setSummarizingPhase(false);
        setBusy(false);
        setProgressValue(0);
      }
    },
    [disabled, siteId, persist]
  );

  const onPickFiles = () => {
    if (disabled || busy) return;
    inputRef.current?.click();
  };

  const onFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const list = e.target.files;
    e.target.value = "";
    if (!list?.length) return;
    await processInstructionFiles(Array.from(list));
  };

  const onDropZoneDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled || busy) return;
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const onDropZoneDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsDragging(false);
  };

  const onDropZoneDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled || busy) return;
    e.dataTransfer.dropEffect = "copy";
  };

  const onDropZoneDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    const list = e.dataTransfer.files;
    const types = [...e.dataTransfer.types];
        if (disabled) {
      notify.error(NOTIFY_ENABLE_THIS_WORDPRESS_SITE_TO_ADD_MASTER);
      return;
    }
    if (busy) return;
    void processInstructionFiles(Array.from(list));
  };

  const removeAt = (index: number) => {
    const next = sources.filter((_, i) => i !== index);
    void persist(next);
  };

  const combinedPreview = sources
    .map((s) => `=== FILE: ${s.name} ===\n${s.content}`)
    .join("\n\n");

  const saveManualText = async (nextContent: string) => {
    if (!manualLoadedRef.current) {
      pendingManualSaveRef.current = nextContent;
      manualDirtyRef.current = true;
      setManualText(nextContent);
      return;
    }
    const trimmed = nextContent.trim();
    const others = sources.filter((s) => s.name !== "master-rules.md");
    const next: MasterInstructionSource[] = trimmed
      ? [
          ...others,
          { name: "master-rules.md", content: trimmed, uploadedAt: Date.now() },
        ]
      : others;
    manualDirtyRef.current = true;
    setManualText(nextContent);
    const saved = await persist(next);
    manualDirtyRef.current = !saved;
  };

  const applyFormat = (prefix: string, suffix = "") => {
    const el = manualEditorRef.current;
    if (!el) return;
    const start = el.selectionStart ?? manualText.length;
    const end = el.selectionEnd ?? manualText.length;
    const selected = manualText.slice(start, end) || "text";
    const next = `${manualText.slice(0, start)}${prefix}${selected}${suffix}${manualText.slice(end)}`;
    manualDirtyRef.current = true;
    setManualText(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
    });
  };

  if (layout === "dropdown") {
    return (
      <div
        className={`mt-2 flex w-full flex-col gap-2.5 ${COPY}`}
        onDragEnter={onDropZoneDragEnter}
        onDragLeave={onDropZoneDragLeave}
        onDragOver={onDropZoneDragOver}
        onDrop={onDropZoneDrop}
      >
        <FileInput
          ref={inputRef}
          accept=".txt,.md,.markdown,.docx,.pdf,application/pdf"
          multiple
          onChange={onFileChange}
          disabled={disabled || busy}
          tabIndex={-1}
        />
        <div className="flex h-8 shrink-0 items-center justify-between gap-2">
          <h3 className={PROPERTIES_OVERVIEW_PANEL_TITLE_CLASS}>Master Rules</h3>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => applyFormat("**", "**")}
              title="Bold"
              className="inline-flex h-7 w-7 items-center justify-center rounded bg-zinc-900 text-base font-bold text-zinc-200 transition-colors hover:bg-zinc-800 hover:text-white"
            >
              B
            </button>
            <button
              type="button"
              onClick={() => applyFormat("_", "_")}
              title="Italic"
              className="inline-flex h-7 w-7 items-center justify-center rounded bg-zinc-900 text-base italic text-zinc-200 transition-colors hover:bg-zinc-800 hover:text-white"
            >
              I
            </button>
            <button
              type="button"
              onClick={() => applyFormat("\n- ")}
              title="Bullet list"
              className="inline-flex h-7 items-center justify-center rounded bg-zinc-900 px-2 text-base font-medium text-zinc-200 transition-colors hover:bg-zinc-800 hover:text-white"
            >
              List
            </button>
            <button
              type="button"
              onClick={() => saveManualText(manualText)}
              className="inline-flex h-7 items-center justify-center rounded bg-[#84bd00] px-2.5 text-base font-semibold text-black transition-colors hover:bg-[#95d400]"
            >
              Save
            </button>
          </div>
        </div>
        {sources
          .filter((source) => source.name !== MANUAL_RULES_FILE && source.content.trim())
          .flatMap((source) => addedRuleCards(source))
          .map((rule) => (
            <div key={rule.id} className="rounded-md bg-zinc-900 px-3 py-2.5">
              <div className="text-base font-semibold text-white">{rule.title}</div>
              {rule.body ? (
                <p className="mt-1 whitespace-pre-wrap text-base leading-relaxed text-zinc-200">{rule.body}</p>
              ) : null}
            </div>
          ))}
        <textarea
          ref={manualEditorRef}
          value={manualText}
          readOnly={false}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          onChange={(e) => {
            manualDirtyRef.current = true;
            setManualText(e.target.value);
          }}
          onBlur={(e) => saveManualText(e.target.value)}
          rows={5}
          placeholder="Write master rules, brand guidelines, tone, or restrictions..."
          aria-label="Master Rules"
          className="pointer-events-auto w-full resize-y rounded-md bg-zinc-900 px-3 py-2.5 text-base leading-relaxed text-white caret-white placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        />
        <div
          role="button"
          tabIndex={disabled || busy ? -1 : 0}
          aria-label="Drop master rule files here or press Enter to browse"
          onClick={() => {
            if (!disabled && !busy) onPickFiles();
          }}
          onKeyDown={(e) => {
            if (disabled || busy) return;
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onPickFiles();
            }
          }}
          className={`flex h-12 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-white/20 bg-zinc-900/60 px-3 ${
            isDragging ? "ring-2 ring-primary" : ""
          }`}
        >
          {busy ? (
            <span className="master-rules-drop-hint text-base">
              {summarizingPhase ? "Extracting nested triples…" : "Reading file…"}
            </span>
          ) : (
            <>
              <Upload className="master-rules-drop-hint h-4 w-4" aria-hidden />
              <span className="master-rules-drop-hint text-base">Drop files</span>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`space-y-3 ${COPY}`}>
      <FileInput
        ref={inputRef}
        accept=".txt,.md,.markdown,.docx,.pdf,application/pdf"
        multiple
        onChange={onFileChange}
        disabled={disabled || busy}
        tabIndex={-1}
      />

      <div
        role="button"
        tabIndex={disabled || busy ? -1 : 0}
        aria-label="Drop instruction files here or click to browse"
        aria-disabled={disabled || busy}
        aria-busy={busy}
        onClick={() => onPickFiles()}
        onKeyDown={(e) => {
          if (disabled || busy) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onPickFiles();
          }
        }}
        onDragEnter={onDropZoneDragEnter}
        onDragLeave={onDropZoneDragLeave}
        onDragOver={onDropZoneDragOver}
        onDrop={onDropZoneDrop}
        className={`flex min-h-[9rem] cursor-pointer flex-col items-center justify-center gap-2 rounded-none border-0 bg-black px-4 py-8 text-center ${COPY} ${
          isDragging ? "ring-2 ring-primary" : ""
        } ${disabled || busy ? "cursor-not-allowed" : ""}`}
      >
        <Upload className="h-8 w-8 text-primary" aria-hidden />
        <div className="font-semibold text-white">
          {busy
            ? summarizingPhase
              ? "Extracting nested triples…"
              : "Reading files…"
            : isDragging
              ? "Drop to add"
              : "Drop files here or click to browse"}
        </div>
        <p className={SETTINGS_STUDIO_DESC_CLASS}>.txt, .md, .docx, .pdf</p>
        {busy && (
          <div className="mt-2 w-full max-w-md px-1">
            <Progress value={progressValue} className="h-2 w-full bg-white/10" />
            <p className={`mt-1 ${SETTINGS_STUDIO_DESC_CLASS}`}>
              {summarizingPhase ? "Extracting nested triples…" : "Reading file…"}
            </p>
          </div>
        )}
      </div>

      {sources.length > 0 && (
        <ul className="space-y-2">
          {sources.map((s, i) => (
            <li
              key={`${s.name}-${s.uploadedAt}-${i}`}
              className={`${SETTINGS_STUDIO_SUBPANEL_CLASS} flex-row items-center justify-between gap-3 py-2`}
            >
              <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <FileText className="h-4 w-4 shrink-0 text-primary" />
                  <span className="break-words font-medium text-white">{s.name}</span>
                  <span className="shrink-0 tabular-nums text-zinc-400">
                    ({s.content.length.toLocaleString()} chars)
                  </span>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {s.content.trim() ? (
                  <Button
                    variant="quiet"
                    type="button"
                    disabled={disabled || busy}
                    onClick={() =>
                      downloadStoredText(
                        s.name === GBP_ADDRESS_MASTER_RULES_FILENAME || isGbpAddressJsonKind(s.kind)
                          ? s.name
                          : summaryDownloadFilename(s.name, s.kind),
                        s.content,
                      )
                    }
                  >
                    <Download className="h-4 w-4" />
                    <span className="ml-1 hidden sm:inline">Download</span>
                  </Button>
                ) : null}
                <Button
                  size="icon"
                  icon={Trash2}
                  aria-label="Remove file"
                  variant="quiet"
                  type="button"
                  disabled={disabled || busy}
                  onClick={() => removeAt(i)}
                  title="Remove file"
                />
              </div>
            </li>
          ))}
        </ul>
      )}

      {sources.length > 0 && (
        <div className="bg-black">
          <RowButton type="button" onClick={() => setPreviewOpen((o) => !o)}>
            Combined text preview
            {previewOpen ? (
              <ChevronUp className="h-4 w-4 text-white" />
            ) : (
              <ChevronDown className="h-4 w-4 text-white" />
            )}
          </RowButton>
          {previewOpen && (
            <pre
              className={`max-h-64 overflow-auto rounded-none bg-zinc-950 p-3 leading-snug whitespace-pre-wrap break-words ${COPY}`}
            >
              {combinedPreview}
            </pre>
          )}
        </div>
      )}
    </div>
  );
};
