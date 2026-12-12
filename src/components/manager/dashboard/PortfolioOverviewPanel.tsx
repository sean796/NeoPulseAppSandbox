import { useEffect, useMemo, useState } from "react";
import { AlertCircle } from "lucide-react";
import { AgentWidgetCanvas } from "@/components/design-surface/AgentWidgetCanvas";
import { fetchChangelogArchive } from "@/lib/changelog/changelog-api";
import {
  fetchGoogleSeoArchive,
  type GoogleSeoArchiveEntry,
} from "@/lib/google-seo-updates/google-seo-live-prompt";
import { readLatestCachedReportingOverviewBrief } from "@/lib/reporting/reporting-overview-brief";
import { selectChangelogEntriesForSummary } from "@/lib/task-summary-email/task-summary-email-changelog";
import { selectLatestGoogleSeoEntryForSummary } from "@/lib/task-summary-email/task-summary-email-seo-updates";
import type { TaskSummaryChangelogEntry } from "@/lib/task-summary-email/task-summary-email-types";

function compactGoogleBlurb(raw: string | undefined, maxLen = 150): string {
  const first = (raw ?? "").replace(/^\s*[-•*]\s+/, "").split(/\s+-\s+/)[0]?.trim() ?? "";
  if (!first) return "";
  const dotIdx = first.indexOf(". ");
  const sentence = dotIdx > 18 && dotIdx < maxLen ? first.slice(0, dotIdx + 1) : first;
  return sentence.length > maxLen ? `${sentence.slice(0, maxLen - 1).trimEnd()}…` : sentence;
}

function LeadRow({ text }: { text: string }) {
  const colonIdx = text.indexOf(":");
  const lead = colonIdx > 0 && colonIdx < 40 ? text.slice(0, colonIdx) : null;
  const body = lead ? text.slice(colonIdx + 1).trim() : text;
  return (
    <li className="bg-black/60 px-3 py-2.5 text-base leading-relaxed">
      {lead ? (
        <>
          <span className="font-semibold text-white">{lead}</span>
          <span className="text-zinc-300">: {body}</span>
        </>
      ) : (
        <span className="text-zinc-200">{body}</span>
      )}
    </li>
  );
}

/** Universal portfolio summary view (main /dashboard tab): Google News, Highlights, Immediate Actions, Changelog. */
export function PortfolioOverviewPanel() {
  const [googleEntry, setGoogleEntry] = useState<GoogleSeoArchiveEntry | null>(null);
  const [googleLoading, setGoogleLoading] = useState(true);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [changelogEntry, setChangelogEntry] = useState<TaskSummaryChangelogEntry | null>(null);

  const cachedBrief = useMemo(() => readLatestCachedReportingOverviewBrief(), []);

  useEffect(() => {
    let cancelled = false;
    setGoogleLoading(true);
    setGoogleError(null);
    fetchGoogleSeoArchive()
      .then((state) => {
        if (cancelled) return;
        setGoogleEntry(selectLatestGoogleSeoEntryForSummary(state.entries));
        setGoogleLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setGoogleError(err instanceof Error ? err.message : "Could not load Google bulletin.");
        setGoogleLoading(false);
      });
    fetchChangelogArchive()
      .then((state) => {
        if (cancelled) return;
        const picked = selectChangelogEntriesForSummary(state.entries);
        setChangelogEntry(picked[0] ?? null);
      })
      .catch(() => {
        // Non-blocking universal changelog
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const newsWidget = (
    <div className="min-h-[88px]">
      {googleError ? (
        <section
          aria-label="Google News report"
          className="flex items-center gap-2.5 rounded-md bg-app-panel px-5 py-3.5 text-base text-zinc-200"
          style={{ borderTop: "2px solid var(--app-danger)" }}
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-app-danger" aria-hidden />
          <span>Google bulletin unavailable: {googleError}</span>
        </section>
      ) : googleEntry ? (
        <section
          aria-label="Google News report"
          className="flex flex-col gap-2.5 rounded-md bg-app-panel px-5 py-3.5"
          style={{ borderTop: "2px solid var(--app-data-accent)" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="shrink-0 text-base font-semibold uppercase tracking-wider text-app-data">
                Google News
              </span>
              <span className="truncate text-base font-semibold text-white">
                {googleEntry.title}
              </span>
            </div>
            {googleEntry.date ? (
              <span className="shrink-0 text-base tabular-nums text-zinc-400">
                {googleEntry.date}
              </span>
            ) : null}
          </div>
          <ul className="flex flex-col divide-y divide-zinc-800/80">
            {googleEntry.items.slice(0, 4).map((item, idx) => {
              const blurb = compactGoogleBlurb(item.whatChanged);
              return (
                <li
                  key={`${item.title}-${idx}`}
                  className="bg-black/60 px-3 py-2.5 text-base leading-relaxed"
                >
                  <span className="font-semibold text-white">{item.title}</span>
                  {blurb ? <span className="text-zinc-300">: {blurb}</span> : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <section
          aria-label="Google News report"
          className="flex flex-col gap-1 rounded-md bg-app-panel px-5 py-3.5"
          style={{ borderTop: "2px solid var(--app-data-accent)" }}
        >
          <span className="text-base font-semibold uppercase tracking-wider text-app-data">
            Google News
          </span>
          <p className="text-base text-muted-foreground">
            {googleLoading ? "Loading Google bulletin..." : "No Google bulletin yet."}
          </p>
        </section>
      )}
    </div>
  );

  const highlightsWidget = (
    <section
      aria-label="Portfolio highlights"
      className="flex min-h-[210px] flex-1 flex-col rounded-md bg-app-panel px-5 py-3.5"
      style={{ borderTop: "2px solid var(--app-accent)" }}
    >
      <div className="mb-2 flex shrink-0 items-center justify-between gap-2 border-b border-zinc-800/80 pb-2">
        <span className="text-base font-semibold uppercase tracking-wider text-app-accent">
          Portfolio Highlights
        </span>
        <span className="text-base tabular-nums text-zinc-500">
          {cachedBrief?.brief.highlights.length ?? 0}
        </span>
      </div>
      {cachedBrief?.brief.highlights.length ? (
        <ul className="flex flex-col divide-y divide-zinc-800/80">
          {cachedBrief.brief.highlights.map((item, idx) => (
            <LeadRow key={idx} text={item} />
          ))}
        </ul>
      ) : (
        <p className="text-base text-muted-foreground">No portfolio highlights yet.</p>
      )}
    </section>
  );

  const actionsWidget = (
    <section
      aria-label="Portfolio immediate actions"
      className="flex min-h-[210px] flex-1 flex-col rounded-md bg-app-panel px-5 py-3.5"
      style={{ borderTop: "2px solid var(--app-warning)" }}
    >
      <div className="mb-2 flex shrink-0 items-center justify-between gap-2 border-b border-zinc-800/80 pb-2">
        <span className="text-base font-semibold uppercase tracking-wider text-app-warning">
          Immediate Actions
        </span>
        <span className="text-base tabular-nums text-zinc-500">
          {cachedBrief?.brief.immediateActions.length ?? 0}
        </span>
      </div>
      {cachedBrief?.brief.immediateActions.length ? (
        <ul className="flex flex-col divide-y divide-zinc-800/80">
          {cachedBrief.brief.immediateActions.map((item, idx) => (
            <LeadRow key={idx} text={item} />
          ))}
        </ul>
      ) : (
        <p className="text-base text-muted-foreground">No immediate actions flagged.</p>
      )}
    </section>
  );

  const changelogWidget = changelogEntry ? (
    <section
      aria-label="Pulse changelog"
      className="flex shrink-0 flex-col gap-2.5 rounded-md bg-app-panel px-5 py-3.5"
      style={{ borderTop: "2px solid #a1a1aa" }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="shrink-0 text-base font-semibold uppercase tracking-wider text-zinc-300">
            Pulse Changelog
          </span>
          <span className="truncate text-base font-semibold text-white">
            {changelogEntry.title}
          </span>
        </div>
        {changelogEntry.date ? (
          <span className="shrink-0 text-base tabular-nums text-zinc-400">
            {changelogEntry.date}
          </span>
        ) : null}
      </div>
      {changelogEntry.bullets.length > 0 ? (
        <ul className="flex flex-col divide-y divide-zinc-800/80">
          {changelogEntry.bullets.map((bullet, idx) => (
            <LeadRow key={idx} text={bullet} />
          ))}
        </ul>
      ) : null}
    </section>
  ) : null;

  return (
    <AgentWidgetCanvas
      surfaceId="sites.overview"
      className="animate-profile-fade flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-black px-5 py-4"
      widgets={{
        "sites.overview_news": () => newsWidget,
        "sites.overview_highlights": () => highlightsWidget,
        "sites.overview_actions": () => actionsWidget,
        "sites.overview_changelog": () => changelogWidget,
      }}
    />
  );
}
