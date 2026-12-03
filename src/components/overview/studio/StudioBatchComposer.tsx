import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Plus, Upload, X } from "lucide-react";
import { CreatorStudioSplashVisual } from "@/components/overview/studio/CreatorStudioSplashVisual";
import {
  STUDIO_ACTION_PILL_CLASS,
  StudioComposeCard,
} from "@/components/overview/studio/StudioComposeCard";
import { cn } from "@/lib/utils";
import { Field } from "@/ui";

export type StudioBatchComposerProps = {
  title: string;
  items: string[];
  onItemsChange: (items: string[]) => void;
  batchCount: number;
  onBatchCountChange: (n: number) => void;
  busy?: boolean;
  dropInstruction: string;
  writePlaceholder: string;
  itemPlaceholder: (index: number) => string;
  itemAriaLabel: (index: number) => string;
  removeItemAriaLabel?: (index: number) => string;
  /** Optional inline trailing control per row (before the remove button). */
  itemTrailing?: (index: number) => ReactNode;
  /** Optional notification when a row is removed by index (keeps parallel row metadata aligned). */
  onRemoveItem?: (index: number) => void;
  /** Keep drop glass dismissed when rows carry non-text content (e.g. attached links). */
  hasExtraContent?: boolean;
  listAriaLabel: string;
  addLabel: string;
  batchCountLabel: string;
  secondaryField: {
    placeholder: string;
    value: string;
    onChange: (v: string) => void;
    ariaLabel: string;
  };
  /** Extra footer pills after Browse files (Template, Clients, etc.). */
  footerPills?: ReactNode;
  browseLabel?: string;
  loadedFileLabel?: string | null;
  statusLabel?: string | null;
  statusIsError?: boolean;
  fileAccept: string;
  fileInputId?: string;
  multipleFiles?: boolean;
  onPickFiles: (files: File[]) => void;
  overlay?: ReactNode;
  overlayOpen?: boolean;
  /** Optional primary action under Add (e.g. Create N tasks). */
  wellTrailing?: ReactNode;
  /** Skip frosted drop glass (e.g. when editing a selected item). */
  skipDropGlass?: boolean;
  /** Lock batch count input (e.g. when editing a single selected item). */
  batchCountReadOnly?: boolean;
  /** Click empty canvas outside the compose card (switch out of selected item). */
  onCanvasClick?: () => void;
  maxBatch?: number;
};

/**
 * Exact Creator Studio batch composer card.
 * Used by Creator Studio and Task Manager with the same layout.
 */
export function StudioBatchComposer({
  title,
  items,
  onItemsChange,
  batchCount,
  onBatchCountChange,
  busy = false,
  dropInstruction,
  writePlaceholder,
  itemPlaceholder,
  itemAriaLabel,
  removeItemAriaLabel = (index) => `Remove item ${index + 1}`,
  itemTrailing,
  onRemoveItem,
  hasExtraContent = false,
  listAriaLabel,
  addLabel,
  batchCountLabel,
  secondaryField,
  footerPills,
  browseLabel = "Browse files",
  loadedFileLabel = null,
  statusLabel = null,
  statusIsError = false,
  fileAccept,
  fileInputId,
  multipleFiles = true,
  onPickFiles,
  overlay,
  overlayOpen = false,
  wellTrailing,
  skipDropGlass = false,
  batchCountReadOnly = false,
  onCanvasClick,
  maxBatch = 50,
}: StudioBatchComposerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const composeCardRef = useRef<HTMLDivElement>(null);
  const rowInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const pendingFocusIndexRef = useRef<number | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [zoneEngaged, setZoneEngaged] = useState(false);

  const normalizedItems = Array.from({ length: Math.max(1, batchCount) }, (_, i) => items[i] ?? "");
  const hasDropContent = Boolean(
    normalizedItems.some((item) => item.trim().length > 0) || loadedFileLabel || hasExtraContent,
  );
  const showDropGlass =
    !skipDropGlass && !dragActive && !zoneEngaged && !hasDropContent && !busy && !overlayOpen;

  useEffect(() => {
    if (!showDropGlass && !overlayOpen && zoneEngaged && pendingFocusIndexRef.current === null) {
      rowInputRefs.current[0]?.focus();
    }
  }, [overlayOpen, showDropGlass, zoneEngaged]);

  useEffect(() => {
    const idx = pendingFocusIndexRef.current;
    if (idx === null) return;
    pendingFocusIndexRef.current = null;
    rowInputRefs.current[idx]?.focus();
  }, [batchCount]);

  useEffect(() => {
    if (!zoneEngaged) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && composeCardRef.current?.contains(target)) return;
      if (
        target?.closest(
          "[data-radix-popper-content-wrapper], [role='listbox'], [role='dialog'], [role='menu'], [role='option']",
        )
      ) {
        return;
      }
      if (!hasDropContent) setZoneEngaged(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [zoneEngaged, hasDropContent]);

  const commitItems = useCallback(
    (nextItems: string[]) => {
      const safe = nextItems.length > 0 ? nextItems : [""];
      onItemsChange(safe);
      if (safe.length !== batchCount) onBatchCountChange(safe.length);
    },
    [batchCount, onBatchCountChange, onItemsChange],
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
    if (normalizedItems.length >= maxBatch) return;
    const next = [...normalizedItems, ""];
    pendingFocusIndexRef.current = next.length - 1;
    setZoneEngaged(true);
    commitItems(next);
  }, [commitItems, maxBatch, normalizedItems]);

  const handleRemoveItem = useCallback(
    (index: number) => {
      if (normalizedItems.length <= 1) return;
      const next = normalizedItems.filter((_, i) => i !== index);
      pendingFocusIndexRef.current = Math.max(0, index - 1);
      onRemoveItem?.(index);
      commitItems(next);
    },
    [commitItems, normalizedItems, onRemoveItem],
  );

  const handleBatchCountField = useCallback(
    (raw: string) => {
      const n = parseInt(raw, 10);
      const next = Number.isNaN(n) ? 1 : Math.max(1, Math.min(maxBatch, n));
      onBatchCountChange(next);
      if (next > normalizedItems.length) {
        commitItems([
          ...normalizedItems,
          ...Array.from({ length: next - normalizedItems.length }, () => ""),
        ]);
      } else if (next < normalizedItems.length) {
        commitItems(normalizedItems.slice(0, next));
      }
    },
    [commitItems, maxBatch, normalizedItems, onBatchCountChange],
  );

  return (
    <StudioComposeCard
      title={title}
      cardRef={composeCardRef}
      dragActive={dragActive}
      disabled={busy}
      onCanvasClick={onCanvasClick}
      onDragEnter={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!busy) setDragActive(true);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
        if (!busy) setDragActive(true);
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
        if (!busy) onPickFiles(Array.from(e.dataTransfer?.files ?? []));
      }}
      well={
        <div className="flex flex-col gap-2">
          <ul className="flex flex-col gap-2" aria-label={listAriaLabel}>
            {normalizedItems.map((item, idx) => (
              <li key={idx} className="flex items-center gap-2.5 bg-zinc-900/75 px-3 py-1.5">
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
                  disabled={busy || overlayOpen}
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
                  placeholder={itemPlaceholder(idx)}
                  aria-label={itemAriaLabel(idx)}
                  autoComplete="off"
                  className="h-9 min-w-0 flex-1 border-0 bg-transparent text-base font-semibold text-white outline-none placeholder:font-medium placeholder:text-zinc-500 disabled:opacity-50"
                />
                {itemTrailing?.(idx)}
                {normalizedItems.length > 1 ? (
                  <button
                    type="button"
                    disabled={busy || overlayOpen}
                    onClick={() => handleRemoveItem(idx)}
                    aria-label={removeItemAriaLabel(idx)}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center text-zinc-400 transition-colors hover:text-white disabled:opacity-40"
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={busy || overlayOpen || normalizedItems.length >= maxBatch}
              onClick={handleAddItem}
              className="inline-flex h-9 items-center gap-1.5 rounded-none bg-black px-3 text-base font-bold text-zinc-200 transition-colors hover:text-white disabled:opacity-50"
            >
              <Plus className="h-4 w-4 text-primary" aria-hidden />
              <span>{addLabel}</span>
            </button>
            {wellTrailing}
          </div>
        </div>
      }
      splash={
        <div
          aria-hidden={!showDropGlass}
          className={cn(
            "absolute inset-0 flex flex-col items-center justify-center gap-6 bg-zinc-950/70 px-4 pt-6 pb-5 backdrop-blur-md transition-opacity duration-200",
            showDropGlass
              ? "pointer-events-auto opacity-100"
              : "pointer-events-none invisible opacity-0",
          )}
        >
          <CreatorStudioSplashVisual />
          <span className="relative z-[1] w-full max-w-2xl text-left text-xl font-bold tracking-tight text-white">
            {dropInstruction}
          </span>
          <input
            type="text"
            readOnly
            tabIndex={showDropGlass ? 0 : -1}
            disabled={busy || !showDropGlass}
            value=""
            placeholder={writePlaceholder}
            aria-label={writePlaceholder}
            onClick={() => setZoneEngaged(true)}
            onFocus={() => setZoneEngaged(true)}
            className="h-10 w-full max-w-2xl cursor-text rounded-none border-0 bg-zinc-900 px-3 text-base font-semibold text-white outline-none placeholder:font-semibold placeholder:text-zinc-400"
          />
        </div>
      }
      overlay={overlay}
      overlayOpen={overlayOpen}
      footer={
        <>
          <div className="flex h-8 items-center justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <button
                type="button"
                className={STUDIO_ACTION_PILL_CLASS}
                disabled={busy}
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload className="h-4 w-4 text-primary" aria-hidden />
                <span>{browseLabel}</span>
              </button>
              {footerPills}
            </div>
            <span
              className={cn(
                "min-w-0 truncate text-base font-semibold",
                statusIsError ? "text-primary" : "text-zinc-300",
                !statusLabel && !loadedFileLabel && "invisible",
              )}
              aria-live="polite"
            >
              {statusLabel || loadedFileLabel || "Ready"}
            </span>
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
              placeholder={secondaryField.placeholder}
              value={secondaryField.value}
              onChange={(e) => secondaryField.onChange(e.target.value)}
              disabled={busy}
              autoComplete="off"
              aria-label={secondaryField.ariaLabel}
            />
            <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-2">
              <div className="flex h-8 items-center rounded-none bg-zinc-800/90 px-2 text-base font-semibold text-zinc-300">
                <span>{batchCountLabel}</span>
              </div>
              <Field
                type="number"
                min={1}
                max={maxBatch}
                step={1}
                value={Math.max(1, batchCount)}
                onChange={(e) => handleBatchCountField(e.target.value)}
                disabled={busy || batchCountReadOnly}
                aria-label={batchCountLabel}
                title={batchCountLabel}
                placeholder=""
              />
            </div>
          </div>
        </>
      }
      afterCard={
        <input
          id={fileInputId}
          ref={fileInputRef}
          type="file"
          multiple={multipleFiles}
          accept={fileAccept}
          className="hidden"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            onPickFiles(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      }
    />
  );
}
