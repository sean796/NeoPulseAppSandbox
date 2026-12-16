import type { ReactNode } from "react";
import { ChevronRight, Pencil } from "lucide-react";
import {
  CONTENT_OPTIMIZER_ACTIVE_ROW_HIGHLIGHT_CLASS,
} from "@/components/overview/overview-tab/overview-tab-content-constants";
import { DASHBOARD_LIST_CHECKBOX_CLASS } from "@/components/shared/workspace-checkbox-styles";
import { OverviewSitemapLeftDockClickEdit } from "@/components/overview/studio/OverviewSitemapLeftDockClickEdit";
import { OverviewSitemapLeftDockPlaceholder } from "@/components/overview/studio/OverviewSitemapLeftDockPlaceholder";
import {
  StudioLeftDockFrame,
} from "@/components/overview/studio/StudioLeftDockFrame";
import { cn } from "@/lib/utils";
import { Button, Checkbox, Field, RowButton } from "@/ui";

function stopDockFieldBubble(e: { stopPropagation: () => void }) {
  e.stopPropagation();
}

export type StudioLeftDockPlaceholderItem = {
  kind: "placeholder";
  id: string;
  slotNum: number;
  loading?: boolean;
  canGenerate?: boolean;
  onGenerate?: () => void;
  badgePrefix?: string;
  readyLabel?: string;
  waitingLabel?: string;
  /** When backed by a real DB row, keep the left checkbox for bulk select/delete. */
  showCheckbox?: boolean;
  checked?: boolean;
  checkboxDisabled?: boolean;
  onToggleChecked?: () => void;
  checkboxAriaLabel?: string;
  selected?: boolean;
};

export type StudioLeftDockEditableItem = {
  kind: "editable";
  id: string;
  selected?: boolean;
  busy?: boolean;
  checked?: boolean;
  checkboxDisabled?: boolean;
  onToggleChecked?: () => void;
  onCheckboxClick?: (e: React.MouseEvent) => void;
  checkboxAriaLabel?: string;
  titleValue: string;
  titleAriaLabel: string;
  onTitleChange?: (value: string) => void;
  titleDisabled?: boolean;
  /** Editable URL line (Creator Studio) or read-only secondary line (Task Manager). */
  secondaryMode: "url" | "display";
  secondaryValue: string;
  secondaryAriaLabel: string;
  onSecondaryChange?: (value: string) => void;
  secondaryDisabled?: boolean;
  titleDone?: boolean;
  trailing?: ReactNode;
  onOpen: () => void;
  openAriaLabel: string;
};

export type StudioLeftDockStandardItem = {
  kind: "standard";
  id: string;
  selected?: boolean;
  busy?: boolean;
  checked?: boolean;
  checkboxDisabled?: boolean;
  onToggleChecked?: () => void;
  onCheckboxClick?: (e: React.MouseEvent) => void;
  checkboxAriaLabel?: string;
  onSelect: (e: React.MouseEvent) => void;
  children: ReactNode;
  trailing?: ReactNode;
};

export type StudioLeftDockSectionItem = {
  kind: "section";
  id: string;
  title: string;
  count?: number;
  onEdit?: () => void;
  onDelete?: () => void;
  draftValue?: string;
  onDraftChange?: (value: string) => void;
  onDraftSubmit?: () => void;
  draftPlaceholder?: string;
};

export type StudioLeftDockItem =
  | StudioLeftDockPlaceholderItem
  | StudioLeftDockEditableItem
  | StudioLeftDockStandardItem
  | StudioLeftDockSectionItem;

export type StudioLeftDockProps = {
  ariaLabel: string;
  row1: ReactNode;
  row2: ReactNode;
  row3?: ReactNode | null;
  row4: ReactNode;
  banner?: ReactNode | null;
  listAriaLabel: string;
  items: StudioLeftDockItem[];
  /** When true and items empty, show loading placeholder slots. */
  loading?: boolean;
  loadingSlotCount?: number;
  /** Empty non-loading body (default reserved min height). */
  emptyContent?: ReactNode;
  setRowRef?: (id: string, el: HTMLLIElement | null) => void;
  onEmptyAreaClick?: () => void;
  /** Optional localStorage key for dock width persistence. */
  widthStorageKey?: string;
  className?: string;
};

function StudioLeftDockRow({
  item,
  setRowRef,
}: {
  item: StudioLeftDockItem;
  setRowRef?: (id: string, el: HTMLLIElement | null) => void;
}): React.ReactElement {
  if (item.kind === "section") {
    return (
      <li key={item.id} className="list-none">
        <div className="flex h-11 items-center gap-2 border-b border-white/10 bg-zinc-900 px-3">
          <h3 className="min-w-0 flex-1 truncate text-base font-semibold text-white">
            {item.title}
            {typeof item.count === "number" ? (
              <span className="ml-2 tabular-nums text-muted-foreground">{item.count}</span>
            ) : null}
          </h3>
          {item.onEdit ? (
            <Button
              size="icon"
              icon={Pencil}
              variant="quiet"
              aria-label={`Edit section ${item.title}`}
              onClick={item.onEdit}
            />
          ) : null}
          {item.onDelete ? (
            <Button variant="quiet" type="button" onClick={item.onDelete}>
              Delete
            </Button>
          ) : null}
        </div>
        {item.onDraftChange && item.onDraftSubmit ? (
          <div className="border-b border-white/10 px-3 pb-2 pt-1">
            <Field
              value={item.draftValue ?? ""}
              onChange={(e) => item.onDraftChange?.(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (item.draftValue ?? "").trim()) {
                  item.onDraftSubmit?.();
                }
              }}
              placeholder={item.draftPlaceholder ?? "Add task"}
            />
          </div>
        ) : null}
      </li>
    );
  }

  if (item.kind === "placeholder") {
    return (
      <li
        key={item.id}
        ref={(el) => setRowRef?.(item.id, el)}
        className={cn(
          "group flex items-stretch gap-2.5 border-b border-white/15 transition-colors items-center px-3.5 py-1.5",
          item.selected
            ? "border-l-2 border-primary bg-ui-field"
            : "bg-black hover:bg-black",
        )}
      >
        {item.showCheckbox ? (
          <div className="flex items-center">
            <Checkbox
              checked={Boolean(item.checked)}
              disabled={item.checkboxDisabled}
              onCheckedChange={() => item.onToggleChecked?.()}
              onClick={(e) => e.stopPropagation()}
              aria-label={item.checkboxAriaLabel ?? `Select task ${item.slotNum}`}
              className={DASHBOARD_LIST_CHECKBOX_CLASS}
            />
          </div>
        ) : null}
        <OverviewSitemapLeftDockPlaceholder
          slotNum={item.slotNum}
          loading={item.loading}
          canGenerate={item.canGenerate}
          onGenerate={item.onGenerate}
          badgePrefix={item.badgePrefix}
          readyLabel={item.readyLabel}
          waitingLabel={item.waitingLabel}
        />
      </li>
    );
  }

  if (item.kind === "editable") {
    return (
      <li
        key={item.id}
        ref={(el) => setRowRef?.(item.id, el)}
        className={cn(
          "group flex items-stretch gap-2.5 border-b border-white/15 transition-colors pl-3.5 pr-0 py-0",
          item.busy
            ? cn(
                "border-l-2 border-semantic-analysis bg-semantic-analysis/25",
                CONTENT_OPTIMIZER_ACTIVE_ROW_HIGHLIGHT_CLASS,
              )
            : item.selected
              ? "border-l-2 border-primary bg-ui-field"
              : "bg-black hover:bg-black",
        )}
      >
        <div className="flex items-center">
          <Checkbox
            checked={Boolean(item.checked)}
            disabled={item.checkboxDisabled}
            onCheckedChange={() => item.onToggleChecked?.()}
            onClick={(e) => {
              e.stopPropagation();
              item.onCheckboxClick?.(e);
            }}
            aria-label={item.checkboxAriaLabel ?? item.titleAriaLabel}
            className={DASHBOARD_LIST_CHECKBOX_CLASS}
          />
        </div>
        <div
          className="flex min-h-[4.25rem] min-w-0 flex-1 flex-col justify-center gap-1 py-1.5 text-left"
          onClick={stopDockFieldBubble}
          onKeyDown={stopDockFieldBubble}
          onPointerDown={stopDockFieldBubble}
        >
          <OverviewSitemapLeftDockClickEdit
            kind="title"
            value={item.titleValue}
            disabled={item.titleDisabled || !item.onTitleChange}
            ariaLabel={item.titleAriaLabel}
            onChange={(value) => item.onTitleChange?.(value)}
            done={item.titleDone}
          />
          {item.secondaryMode === "url" ? (
            <OverviewSitemapLeftDockClickEdit
              kind="url"
              value={item.secondaryValue}
              disabled={item.secondaryDisabled || !item.onSecondaryChange}
              ariaLabel={item.secondaryAriaLabel}
              onChange={(value) => item.onSecondaryChange?.(value)}
            />
          ) : (
            <OverviewSitemapLeftDockClickEdit
              kind="display"
              value={item.secondaryValue}
              disabled
              ariaLabel={item.secondaryAriaLabel}
              onChange={() => undefined}
            />
          )}
        </div>
        {item.trailing ?? null}
        <button
          type="button"
          aria-label={item.openAriaLabel}
          title={item.openAriaLabel}
          aria-pressed={item.selected}
          onClick={item.onOpen}
          className={cn(
            "flex w-9 shrink-0 self-stretch items-center justify-center border-l border-white/10 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-primary",
            item.selected
              ? "bg-zinc-800 text-primary hover:bg-zinc-700"
              : "bg-zinc-900/90 text-zinc-400 hover:bg-zinc-800 hover:text-white",
          )}
        >
          <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
        </button>
      </li>
    );
  }

  // standard
  return (
    <li
      key={item.id}
      ref={(el) => setRowRef?.(item.id, el)}
      onClick={(e) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest("button, input, a, [role='checkbox']")) return;
        item.onSelect(e);
      }}
      className={cn(
        "group flex cursor-pointer items-center gap-2.5 border-b border-white/15 px-3.5 py-1.5 transition-colors",
        item.busy
          ? cn(
              "border-l-2 border-semantic-analysis bg-semantic-analysis/25",
              CONTENT_OPTIMIZER_ACTIVE_ROW_HIGHLIGHT_CLASS,
            )
          : item.selected
            ? "border-l-2 border-primary bg-ui-field"
            : "bg-black hover:bg-zinc-950",
      )}
    >
      <div className="flex items-center">
        <Checkbox
          checked={Boolean(item.checked)}
          disabled={item.checkboxDisabled}
          onCheckedChange={() => item.onToggleChecked?.()}
          onClick={(e) => {
            e.stopPropagation();
            item.onCheckboxClick?.(e);
          }}
          aria-label={item.checkboxAriaLabel ?? "Select row"}
          className={DASHBOARD_LIST_CHECKBOX_CLASS}
        />
      </div>
      <div className="min-w-0 flex-1">
        <RowButton onClick={item.onSelect}>{item.children}</RowButton>
      </div>
      {item.trailing ?? null}
    </li>
  );
}

/**
 * Exact Creator Studio left dock: frame chrome + shared placeholder / editable / standard / section rows.
 * Used by OverviewSitemapLeftDock and Task Manager (task-dock-adapter).
 */
export function StudioLeftDock({
  ariaLabel,
  row1,
  row2,
  row3,
  row4,
  banner,
  listAriaLabel,
  items,
  loading = false,
  loadingSlotCount = 8,
  emptyContent,
  setRowRef,
  onEmptyAreaClick,
  widthStorageKey,
  className,
}: StudioLeftDockProps): React.ReactElement {
  let body: ReactNode;
  if (loading && items.length === 0) {
    body = (
      <ul
        className="divide-y divide-white/5 px-3.5 py-3"
        aria-busy="true"
        aria-label={listAriaLabel}
      >
        {Array.from({ length: loadingSlotCount }, (_, i) => (
          <li key={`studio-dock-load-${i}`} className="py-3">
            <OverviewSitemapLeftDockPlaceholder slotNum={i + 1} />
          </li>
        ))}
      </ul>
    );
  } else if (items.length === 0) {
    body = emptyContent ?? <div className="min-h-48" aria-hidden />;
  } else {
    body = (
      <ul aria-label={listAriaLabel}>
        <style>{`@keyframes creatorIdeaIn { from { opacity: 0; } to { opacity: 1; } }`}</style>
        {items.map((item) => (
          <StudioLeftDockRow key={item.id} item={item} setRowRef={setRowRef} />
        ))}
      </ul>
    );
  }

  return (
    <StudioLeftDockFrame
      ariaLabel={ariaLabel}
      row1={row1}
      row2={row2}
      row3={row3}
      row4={row4}
      banner={banner}
      onEmptyAreaClick={onEmptyAreaClick}
      widthStorageKey={widthStorageKey}
      className={className}
    >
      {body}
    </StudioLeftDockFrame>
  );
}
