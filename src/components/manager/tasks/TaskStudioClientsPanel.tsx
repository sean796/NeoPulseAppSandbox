import React from "react";
import { Checkbox } from "@/ui";
import { DASHBOARD_LIST_CHECKBOX_CLASS } from "@/components/shared/workspace-checkbox-styles";
import type { WordPressSiteOption } from "@/lib/tasks-types";

export type TaskStudioClientsPanelProps = {
  sites: WordPressSiteOption[];
  selectedSiteIds: string[];
  disabled?: boolean;
  onChange: (nextSiteIds: string[]) => void;
};

/** Full-well client picker matching Creator Studio's VerticalBenchmarkStudioComposeSection. */
export function TaskStudioClientsPanel({
  sites,
  selectedSiteIds,
  disabled = false,
  onChange,
}: TaskStudioClientsPanelProps): React.ReactElement {
  const selectedSet = new Set(selectedSiteIds);
  const allSelected = sites.length > 0 && sites.every((site) => selectedSet.has(site.id));
  const someSelected = sites.some((site) => selectedSet.has(site.id)) && !allSelected;

  const toggleAll = (checked: boolean) => {
    onChange(checked ? sites.map((site) => site.id) : []);
  };

  const toggleOne = (siteId: string, checked: boolean) => {
    if (checked) {
      if (selectedSet.has(siteId)) return;
      onChange([...selectedSiteIds, siteId]);
      return;
    }
    onChange(selectedSiteIds.filter((id) => id !== siteId));
  };

  return (
    <section className="flex h-full min-h-0 flex-col gap-3 p-3">
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-zinc-950">
        <div className="flex h-9 shrink-0 items-center gap-2 px-3 text-base">
          <Checkbox
            checked={allSelected ? true : someSelected ? "indeterminate" : false}
            onCheckedChange={(v) => toggleAll(v === true)}
            disabled={disabled || sites.length === 0}
            aria-label="Select all clients"
            className={DASHBOARD_LIST_CHECKBOX_CLASS}
          />
          <span className="font-bold text-white tabular-nums">
            Clients ({selectedSiteIds.length}/{sites.length})
          </span>
        </div>

        <div className="min-h-0 flex-1 divide-y divide-white/5 overflow-y-auto">
          {sites.length === 0 ? (
            <div className="flex h-28 items-center justify-center px-4 text-center text-base font-semibold text-muted-foreground">
              No clients connected.
            </div>
          ) : (
            sites.map((site) => {
              const checked = selectedSet.has(site.id);
              return (
                <label
                  key={site.id}
                  className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-base hover:bg-zinc-800/60"
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(v) => toggleOne(site.id, v === true)}
                    disabled={disabled}
                    aria-label={`Select ${site.name}`}
                    className={DASHBOARD_LIST_CHECKBOX_CLASS}
                  />
                  <span className="truncate font-semibold text-white">{site.name}</span>
                </label>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
