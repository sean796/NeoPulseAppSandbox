import { useMemo, useState } from "react";
import { Button, Checkbox, Field } from "@/ui";
import { DASHBOARD_LIST_CHECKBOX_CLASS } from "@/components/shared/workspace-checkbox-styles";
import {
  isWhiteLabelOk,
  issueWhiteLabelShareLink,
} from "@/lib/white-label-report/white-label-report-api";
import type { TaskSummaryClientCard } from "@/lib/task-summary-email/task-summary-email-types";

function siteDomain(card: TaskSummaryClientCard): string {
  const raw = card.siteUrl?.trim() || "";
  if (!raw) return card.subtitle;
  try {
    const url = new URL(raw.includes("://") ? raw : `https://${raw}`);
    return url.hostname.replace(/^www\./, "");
  } catch {
    return card.subtitle || raw;
  }
}

export function ReportingOverviewSiteDock({
  cards,
  width,
  onSelectSite,
}: {
  cards: TaskSummaryClientCard[];
  width: number;
  onSelectSite?: (siteId: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [shareBusy, setShareBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cards;
    return cards.filter((card) => {
      const domain = siteDomain(card).toLowerCase();
      return card.name.toLowerCase().includes(q) || domain.includes(q);
    });
  }, [cards, query]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allSelected = filtered.length > 0 && filtered.every((card) => selectedSet.has(card.siteId));
  const someSelected = filtered.some((card) => selectedSet.has(card.siteId));

  const toggleAll = (checked: boolean) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      for (const card of filtered) {
        if (checked) next.add(card.siteId);
        else next.delete(card.siteId);
      }
      return [...next];
    });
  };

  const toggleOne = (siteId: string, checked: boolean) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (checked) next.add(siteId);
      else next.delete(siteId);
      return [...next];
    });
  };

  const openShareHub = () => {
    const siteId = selectedIds.find((id) => filtered.some((card) => card.siteId === id)) ?? filtered[0]?.siteId;
    if (!siteId || shareBusy) return;
    setShareBusy(true);
    const popup = window.open("", "_blank");
    void issueWhiteLabelShareLink({ siteId })
      .then((result) => {
        if (!isWhiteLabelOk(result) || !result.accountsUrl) {
          popup?.close();
          return;
        }
        if (popup) popup.location.href = result.accountsUrl;
      })
      .catch(() => {
        popup?.close();
      })
      .finally(() => setShareBusy(false));
  };

  return (
    <aside
      aria-label="Sites"
      className="flex h-full min-h-0 shrink-0 flex-col bg-black"
      style={{ width, minWidth: width }}
    >
      <div className="flex h-11 shrink-0 items-center px-3">
        <Field
          size="grow"
          placeholder={`Search ${cards.length} sites`}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Search sites"
        />
      </div>
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 px-3">
        <label className="flex min-w-0 items-center gap-2 text-base text-zinc-200">
          <Checkbox
            checked={allSelected ? true : someSelected ? "indeterminate" : false}
            disabled={filtered.length === 0}
            onCheckedChange={(checked) => toggleAll(checked === true)}
            aria-label="Select all"
            className={DASHBOARD_LIST_CHECKBOX_CLASS}
          />
          <span>Select all</span>
        </label>
        <Button
          type="button"
          variant="tool"
          className="h-8 w-[7.5rem] shrink-0 justify-center"
          disabled={shareBusy || filtered.length === 0}
          onClick={openShareHub}
        >
          Share hub
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <p className="px-3 py-3 text-base text-muted-foreground">No sites match.</p>
        ) : (
          filtered.map((card) => {
            const domain = siteDomain(card);
            const checked = selectedSet.has(card.siteId);
            return (
              <div key={card.siteId} className="flex h-14 items-center gap-2 px-3">
                <Checkbox
                  checked={checked}
                  onCheckedChange={(next) => toggleOne(card.siteId, next === true)}
                  aria-label={`Select ${card.name}`}
                  className={DASHBOARD_LIST_CHECKBOX_CLASS}
                />
                <button
                  type="button"
                  className="flex min-w-0 flex-1 flex-col items-start text-left"
                  onClick={() => onSelectSite?.(card.siteId)}
                >
                  <span className="w-full truncate text-base font-medium text-white">{card.name}</span>
                  <span className="w-full truncate text-base text-muted-foreground">{domain}</span>
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}
