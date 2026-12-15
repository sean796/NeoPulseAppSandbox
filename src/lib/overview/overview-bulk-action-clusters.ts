import type { LucideIcon } from "lucide-react";
import {
  Download,
  Recycle,
  FileDown,
  Upload,
} from "lucide-react";
import { notify } from "@/lib/app-notifications";
import { BACKEND_API_BASE } from "@/lib/wordpress-api/connection";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";
import type { OverviewTabController } from "@/hooks/overview/use-overview-tab-controller";

export type OverviewBulkClusterContext = {
  hasDetectedSitemaps: boolean;
  bulkWorkspaceBusy: boolean;
};

export type OverviewBulkClusterActionItem = {
  kind: "action";
  id: string;
  label: string;
  icon: LucideIcon;
  emphasize?: boolean;
  disabled: boolean;
  onSelect: () => void;
  trailing?: string;
  /** When false, flyout stays open after click (multi-pick menus). Default true. */
  closeOnSelect?: boolean;
};

export type OverviewBulkClusterCheckboxItem = {
  kind: "checkbox";
  id: string;
  label: string;
  checked: boolean;
  disabled: boolean;
  onCheckedChange: (checked: boolean) => void;
};

export type OverviewBulkClusterSeparator = { kind: "separator"; id: string };

export type OverviewBulkClusterCategory = { kind: "category"; id: string; label: string };

export type OverviewBulkClusterItem =
  | OverviewBulkClusterActionItem
  | OverviewBulkClusterCheckboxItem
  | OverviewBulkClusterSeparator
  | OverviewBulkClusterCategory;

export type OverviewBulkActionCluster = {
  id: string;
  label: string;
  items: OverviewBulkClusterItem[];
};

export type OverviewBulkClusterColumn = {
  id: string;
  label?: string;
  items: OverviewBulkClusterItem[];
};

/** Split flat cluster items into mega-menu columns (category headers start a column). */
export function groupOverviewClusterItemsIntoColumns(
  items: OverviewBulkClusterItem[],
): OverviewBulkClusterColumn[] {
  const columns: OverviewBulkClusterColumn[] = [];
  let current: OverviewBulkClusterColumn | null = null;

  const flush = () => {
    if (current && current.items.length > 0) {
      columns.push(current);
    }
    current = null;
  };

  for (const item of items) {
    if (item.kind === "separator") {
      flush();
      continue;
    }
    if (item.kind === "category") {
      flush();
      current = { id: item.id, label: item.label, items: [] };
      continue;
    }
    if (!current) {
      current = { id: `col-${columns.length}`, items: [] };
    }
    current.items.push(item);
  }
  flush();
  return columns;
}

export function buildOverviewBulkActionClusters(
  c: OverviewTabController,
  _ctx: OverviewBulkClusterContext,
): OverviewBulkActionCluster[] {
  void _ctx;

  const wordpressItems: OverviewBulkClusterItem[] = [
    { kind: "category", id: "wp-site-cat", label: "Site" },
    {
      kind: "action",
      id: "wp-upload",
      label: "Upload",
      icon: Upload,
      disabled: false,
      onSelect: () => {
        void c.handleBulkUploadToWordPress();
      },
    },
    {
      kind: "action",
      id: "scrape-all",
      label: "Scrape",
      icon: Download,
      disabled: false,
      onSelect: () => void c.handleScrapeAll(),
    },
    {
      kind: "action",
      id: "update-dates",
      label: "Dates",
      icon: Recycle,
      disabled: false,
      onSelect: () => c.handleSetAllDatesToday(),
    },
    { kind: "category", id: "csv-cat", label: "CSV" },
    {
      kind: "action",
      id: "export-csv",
      label: "Overview",
      icon: FileDown,
      disabled: false,
      onSelect: () => void c.handleExportOverviewCsv(),
    },
    {
      kind: "action",
      id: "redirect-csv",
      label: "Redirect",
      icon: FileDown,
      disabled: false,
      onSelect: () => c.handleDownloadSeoRedirectCsv(),
    },
  ];

  if (c.gscQuickWinsFile && BACKEND_API_BASE) {
    wordpressItems.push({
      kind: "action",
      id: "gsc-csv",
      label: "GSC keywords",
      icon: FileDown,
      disabled: false,
      onSelect: () => {
        void (async () => {
          try {
            const filename = c.gscQuickWinsFile;
            const res = await fetch(
              `${BACKEND_API_BASE}/api/gsc/quick-wins-csv/${encodeURIComponent(filename)}`,
              { headers: neoPulseApiHeaders() },
            );
            if (!res.ok) {
              const text = await res.text();
              notify.error(text || "Failed to download GSC CSV.");
              return;
            }
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
          } catch (err: unknown) {
            notify.error(
              err instanceof Error ? err.message : "Failed to download GSC keywords CSV.",
            );
          }
        })();
      },
    });
  }

  wordpressItems.push({
    kind: "action",
    id: "bulk-seo-csv",
    label: "Payload",
    icon: FileDown,
    disabled: false,
    onSelect: () => void c.handleBulkExportSeoCsv(),
  });

  return [
    {
      id: "wordpress",
      label: "WordPress",
      items: wordpressItems,
    },
  ];
}
