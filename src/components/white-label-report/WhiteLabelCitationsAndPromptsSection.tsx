import { useCallback } from "react";
import type {
  WhiteLabelCitedUrl,
  WhiteLabelTrackedPrompt,
} from "@/lib/white-label-report/white-label-report-types";
import {
  shareAiCitationsHasData,
  shareAiPromptsHasData,
} from "@/lib/white-label-report/white-label-share-blank";
import { formatCanadianNumber } from "@/lib/gsc-reporting/gsc-number-format";
import {
  WL_PANEL,
  WL_PANEL_PAD,
  WL_TABLE,
  WL_TD,
  WL_TH,
  WL_UNAVAILABLE,
} from "@/components/white-label-report/white-label-report-theme";
import {
  WhiteLabelSectionHeading,
  WhiteLabelTableToolbar,
} from "@/components/white-label-report/WhiteLabelPaginatedTableBar";
import { useWhiteLabelPaginatedList } from "@/components/white-label-report/white-label-paginated-list";
import { cn } from "@/lib/utils";

function DeltaCell({ value }: { value: number | null }) {
  if (value == null || !Number.isFinite(value)) {
    return <span className="text-[var(--wl-muted)]">-</span>;
  }
  const positive = value > 0;
  const negative = value < 0;
  const arrow = positive ? "▲" : negative ? "▼" : "";
  return (
    <span
      className="font-medium tabular-nums"
      style={{
        color: positive
          ? "var(--wl-positive)"
          : negative
            ? "var(--wl-negative)"
            : "var(--wl-muted)",
      }}
    >
      {arrow ? `${arrow} ` : ""}
      {formatCanadianNumber(Math.abs(value), 1)}%
    </span>
  );
}

function Badge({ children }: { children: string }) {
  const label = children.replace(/_/g, " ").toLowerCase();
  return (
    <span className="inline-flex rounded-[var(--wl-radius)] border border-[var(--wl-border)] bg-[var(--wl-card-bg)] px-2 py-0.5 text-base capitalize text-[var(--wl-ink)]">
      {label}
    </span>
  );
}

export function WhiteLabelCitationsAndPromptsSection({
  citedUrls,
  trackedPrompts,
  promptwatchSkipped,
  promptwatchError,
  hideBlankSections = false,
}: {
  citedUrls: WhiteLabelCitedUrl[];
  trackedPrompts: WhiteLabelTrackedPrompt[];
  promptwatchSkipped?: boolean;
  promptwatchError?: string;
  hideBlankSections?: boolean;
}) {
  const matchCitation = useCallback(
    (row: WhiteLabelCitedUrl, q: string) =>
      row.title.toLowerCase().includes(q) ||
      row.url.toLowerCase().includes(q) ||
      row.sourceType.toLowerCase().includes(q),
    [],
  );
  const matchPrompt = useCallback(
    (row: WhiteLabelTrackedPrompt, q: string) =>
      row.prompt.toLowerCase().includes(q) ||
      row.type.toLowerCase().includes(q) ||
      row.intent.toLowerCase().includes(q),
    [],
  );

  const citationsPager = useWhiteLabelPaginatedList(citedUrls, matchCitation, 10);
  const promptsPager = useWhiteLabelPaginatedList(trackedPrompts, matchPrompt, 10);

  const showCitations = !hideBlankSections || shareAiCitationsHasData({ citedUrls, skipped: promptwatchSkipped || undefined });
  const showPrompts = !hideBlankSections || shareAiPromptsHasData({ trackedPrompts, skipped: promptwatchSkipped || undefined });

  if (hideBlankSections && !showCitations && !showPrompts) {
    return null;
  }

  if (promptwatchSkipped) {
    return (
      <section className="space-y-3">
        <WhiteLabelSectionHeading title="Cited URLs & Tracked Prompts" />
        <div className={WL_UNAVAILABLE}>
          PromptWatch unavailable{promptwatchError ? `: ${promptwatchError}` : ""}
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-5">
      {showCitations ? (
      <div className="space-y-2.5">
        <WhiteLabelSectionHeading title="Cited URLs" />
        <div className={cn(WL_PANEL, "space-y-3", WL_PANEL_PAD)}>
          <WhiteLabelTableToolbar
            query={citationsPager.query}
            onQueryChange={citationsPager.setQuery}
            searchPlaceholder="Filter cited URLs..."
            pageSize={citationsPager.pageSize}
            onPageSizeChange={citationsPager.setPageSize}
            page={citationsPager.page}
            totalPages={citationsPager.totalPages}
            startIdx={citationsPager.startIdx}
            endIdx={citationsPager.endIdx}
            totalFiltered={citationsPager.totalFiltered}
            onPageChange={citationsPager.setPage}
          />

          {citationsPager.pageRows.length === 0 ? (
            <div className={WL_UNAVAILABLE}>
              {citedUrls.length === 0
                ? "No cited URLs for this period."
                : "No cited URLs match this query."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className={WL_TABLE}>
                <thead>
                  <tr>
                    <th className={WL_TH}>URL</th>
                    <th className={cn(WL_TH, "text-right")}>Citations</th>
                    <th className={cn(WL_TH, "text-right")}>Share</th>
                    <th className={cn(WL_TH, "text-right")}>Avg Pos</th>
                    <th className={WL_TH}>Type</th>
                  </tr>
                </thead>
                <tbody>
                  {citationsPager.pageRows.map((row) => (
                    <tr key={row.url}>
                      <td className={cn(WL_TD, "max-w-[28rem]")}>
                        <a
                          href={row.url}
                          target="_blank"
                          rel="noreferrer"
                          className="block truncate underline-offset-2 hover:underline"
                          style={{ color: "var(--wl-accent-secondary)" }}
                          title={row.title || row.url}
                        >
                          {row.title || row.url}
                        </a>
                      </td>
                      <td className={cn(WL_TD, "text-right")}>
                        {formatCanadianNumber(row.citations, 0)}
                      </td>
                      <td className={cn(WL_TD, "text-right")}>
                        {formatCanadianNumber(row.sharePct, 1)}%
                      </td>
                      <td className={cn(WL_TD, "text-right")}>
                        {row.avgPosition != null
                          ? formatCanadianNumber(row.avgPosition, 1)
                          : "-"}
                      </td>
                      <td className={WL_TD}>
                        <Badge>{row.sourceType || "web"}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      ) : null}

      {showPrompts ? (
      <div className="space-y-2.5">
        <WhiteLabelSectionHeading title="Tracked Prompts" />
        <div className={cn(WL_PANEL, "space-y-3", WL_PANEL_PAD)}>
          <WhiteLabelTableToolbar
            query={promptsPager.query}
            onQueryChange={promptsPager.setQuery}
            searchPlaceholder="Filter tracked prompts..."
            pageSize={promptsPager.pageSize}
            onPageSizeChange={promptsPager.setPageSize}
            page={promptsPager.page}
            totalPages={promptsPager.totalPages}
            startIdx={promptsPager.startIdx}
            endIdx={promptsPager.endIdx}
            totalFiltered={promptsPager.totalFiltered}
            onPageChange={promptsPager.setPage}
          />

          {promptsPager.pageRows.length === 0 ? (
            <div className={WL_UNAVAILABLE}>
              {trackedPrompts.length === 0
                ? "No tracked prompts available."
                : "No prompts match this query."}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className={WL_TABLE}>
                <thead>
                  <tr>
                    <th className={WL_TH}>Prompt</th>
                    <th className={cn(WL_TH, "text-right")}>Visibility</th>
                    <th className={cn(WL_TH, "text-right")}>7d Δ</th>
                    <th className={WL_TH}>Type</th>
                    <th className={WL_TH}>Intent</th>
                  </tr>
                </thead>
                <tbody>
                  {promptsPager.pageRows.map((row) => (
                    <tr key={`${row.prompt}|${row.type}|${row.intent}`}>
                      <td className={cn(WL_TD, "max-w-[32rem]")}>
                        <span className="line-clamp-2">{row.prompt}</span>
                      </td>
                      <td className={cn(WL_TD, "text-right")}>
                        {formatCanadianNumber(row.visibility, 1)}%
                      </td>
                      <td className={cn(WL_TD, "text-right")}>
                        <DeltaCell value={row.visibilityDelta7d} />
                      </td>
                      <td className={WL_TD}>
                        {row.type ? <Badge>{row.type}</Badge> : <span className="text-[var(--wl-muted)]">-</span>}
                      </td>
                      <td className={WL_TD}>
                        {row.intent ? <Badge>{row.intent}</Badge> : <span className="text-[var(--wl-muted)]">-</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      ) : null}
    </section>
  );
}
