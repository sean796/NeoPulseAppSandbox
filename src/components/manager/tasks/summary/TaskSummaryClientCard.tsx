import React from "react";
import { ExternalLink } from "lucide-react";
import { GoogleDocBrandIcon } from "@/components/shared/GoogleDocBrandIcon";
import { MeetingBriefCsrButton } from "@/components/white-label-report/MeetingBriefCsrButton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/ui";
import {
  TASK_SUMMARY_HIGHLIGHT_TONES,
  isGoogleDocUrl,
  stripClientNamePrefix,
  toneMeta,
  type TaskSummaryClientCard as ClientCard,
  type TaskSummaryHighlightTone,
} from "@/lib/task-summary-email/task-summary-email-types";
import {
  aiDeltaPill,
  comparisonBarWidths,
  formatAddedMonth,
  formatCount,
  gaugeWidthPct,
  portfolioToneCounts,
  seasonLabelPill,
  sessionsDeltaPill,
  type DeltaPill,
} from "@/lib/task-summary-email/task-summary-email-card-html";
import { CardHeaderActions, EditableRow } from "./TaskSummaryEditableRow";

function MetricPill({ pill }: { pill: DeltaPill | null }): React.ReactElement | null {
  if (!pill) return null;
  return (
    <span
      className="shrink-0 rounded-full px-2.5 py-0.5 text-base font-bold tabular-nums whitespace-nowrap"
      style={{ background: pill.bg, color: pill.fg }}
    >
      {pill.label}
    </span>
  );
}

/** Portfolio-level segmented bar rendered above the client cards. */
export function TaskSummaryPortfolioBar({ cards }: { cards: ClientCard[] }): React.ReactElement | null {
  const counts = portfolioToneCounts(cards);
  if (counts.total <= 1) return null;
  const pct = (n: number) => `${Math.max(4, Math.round((n / counts.total) * 100))}%`;
  return (
    <section className="rounded-md bg-app-panel px-5 py-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-base font-bold uppercase tracking-wider text-zinc-400">
          Client pulse ({counts.total} sites)
        </span>
        <div className="flex flex-wrap items-center gap-4 text-base font-bold tabular-nums">
          {counts.improving > 0 ? (
            <span className="text-[#22c55e]">● {counts.improving} Improving</span>
          ) : null}
          {counts.warming > 0 ? (
            <span className="text-app-warning">● {counts.warming} Warming phase</span>
          ) : null}
          {counts.neutral > 0 ? (
            <span className="text-[#94a3b8]">● {counts.neutral} Neutral</span>
          ) : null}
          {counts.declining > 0 ? (
            <span className="text-app-danger">● {counts.declining} Declining</span>
          ) : null}
        </div>
      </div>
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
        {counts.improving > 0 ? (
          <div style={{ width: pct(counts.improving), background: "#22c55e" }} />
        ) : null}
        {counts.warming > 0 ? (
          <div style={{ width: pct(counts.warming), background: "#f59e0b" }} />
        ) : null}
        {counts.neutral > 0 ? (
          <div style={{ width: pct(counts.neutral), background: "#64748b" }} />
        ) : null}
        {counts.declining > 0 ? (
          <div style={{ width: pct(counts.declining), background: "#ef4444" }} />
        ) : null}
      </div>
    </section>
  );
}

type Props = {
  card: ClientCard;
  cardEditing: boolean;
  onToggleEdit: () => void;
  onChange: (next: ClientCard) => void;
  onOpenMeetingBrief?: () => void;
};

/** Compact top card: status, subtitle, 2-tile visual graphs (monthly GA4 sessions + AI gauge), Done list, takeaway. */
export function TaskSummaryClientCard({
  card,
  cardEditing,
  onToggleEdit,
  onChange,
  onOpenMeetingBrief,
}: Props): React.ReactElement {
  const tone = toneMeta(card.tone);
  const doneTasks = (card.doneTasks ?? []).filter((task) => task.enabled && task.text.trim());
  const openTasks = (card.openTasks ?? []).filter((task) => task.enabled && task.text.trim());
  const {
    sessionsMonthly,
    sessionsMonthlyPrior,
    sessionsMonthlyPct,
    sessions7d,
    sessions7dPrior,
    sessions7dPct,
    monthLabel,
    priorMonthLabel,
    addedDate,
    seasonLabel,
    aiVisibilityPct,
    aiVisibilityDelta,
    aiSentimentScore,
  } = card.metrics;
  const sentimentScore =
    typeof aiSentimentScore === "number" && Number.isFinite(aiSentimentScore)
      ? Math.round(aiSentimentScore)
      : null;
  const nowLabel = monthLabel || "Last mo";
  const prevLabel = priorMonthLabel || "Prior";
  const sessionsHeading =
    monthLabel && priorMonthLabel
      ? `${monthLabel} vs ${priorMonthLabel} GA4 sessions`
      : "GA4 organic sessions";
  const addedLabel = card.tone === "warming" ? formatAddedMonth(addedDate) : null;
  const weekMeta =
    sessions7d === null
      ? null
      : sessions7dPrior != null && sessions7dPrior > 0 && sessions7dPct != null
        ? `7d: ${formatCount(sessions7d)} vs ${formatCount(sessions7dPrior)} (${sessions7dPct > 0 ? "+" : ""}${sessions7dPct}%)`
        : `Last 7d: ${formatCount(sessions7d)}`;
  const sessionsMeta = [weekMeta, addedLabel ? `Added ${addedLabel}` : null].filter(Boolean);
  const hasPrior =
    sessionsMonthly !== null && sessionsMonthlyPrior !== null && sessionsMonthlyPrior > 0;
  const bars =
    sessionsMonthly !== null
      ? hasPrior
        ? comparisonBarWidths(sessionsMonthly, sessionsMonthlyPrior!)
        : { nowPct: 100, priorPct: 0 }
      : null;

  return (
    <section
      className="rounded-md bg-app-panel px-5 py-4"
      style={{ borderLeft: `4px solid ${tone.border}` }}
    >
      <div className="flex h-8 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: tone.dot }} aria-hidden />
          <h3 className="truncate text-lg font-bold text-white">{card.name}</h3>
          <div className="w-[175px] shrink-0">
            {cardEditing ? (
              <Select
                value={card.tone}
                onValueChange={(value) => onChange({ ...card, tone: value as TaskSummaryHighlightTone })}
              >
                <SelectTrigger
                  aria-label={`${card.name} status`}
                  className="h-8 rounded-none border-0 bg-zinc-900 text-base focus-visible:ring-2 [&>span]:line-clamp-none"
                >
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  {TASK_SUMMARY_HIGHLIGHT_TONES.map((row) => (
                    <SelectItem key={row.id} value={row.id} className="text-base">
                      {row.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <span
                className="text-base font-bold uppercase tracking-wider whitespace-nowrap"
                style={{ color: tone.dot }}
              >
                {tone.label}
              </span>
            )}
          </div>
          <MetricPill pill={seasonLabelPill(seasonLabel)} />
        </div>
        <div className="flex h-8 shrink-0 items-center gap-1">
          {onOpenMeetingBrief ? (
            <MeetingBriefCsrButton siteName={card.name} onClick={onOpenMeetingBrief} />
          ) : null}
          <CardHeaderActions editing={cardEditing} onToggleEdit={onToggleEdit} />
        </div>
      </div>

      <EditableRow
        text={card.subtitle}
        textClassName="text-zinc-400"
        cardEditing={cardEditing}
        onCommit={(subtitle) => onChange({ ...card, subtitle })}
      />

      <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-md bg-app-surface p-3.5">
          <div className="mb-3 flex min-h-7 items-center justify-between gap-2">
            <span className="text-base font-bold uppercase tracking-wider text-zinc-400">
              {sessionsHeading}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              {sessionsMonthly !== null ? (
                <span className="text-lg font-bold tabular-nums text-white">
                  {formatCount(sessionsMonthly)}
                </span>
              ) : null}
              <MetricPill pill={sessionsDeltaPill(sessionsMonthlyPct, card.tone)} />
            </div>
          </div>
          {sessionsMonthly === null ? (
            <>
              <p className="py-2 text-base text-zinc-400">Baseline syncing</p>
              {sessionsMeta.length > 0 ? (
                <p className="text-base tabular-nums text-zinc-400">{sessionsMeta.join(" · ")}</p>
              ) : null}
            </>
          ) : (
            <>
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="w-16 shrink-0 whitespace-nowrap text-base text-zinc-400">
                    {nowLabel}
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${bars!.nowPct}%`, background: tone.dot }}
                    />
                  </div>
                  <span className="w-14 shrink-0 text-right text-base font-bold tabular-nums text-white">
                    {formatCount(sessionsMonthly)}
                  </span>
                </div>
                {hasPrior ? (
                  <div className="flex items-center gap-2">
                    <span className="w-16 shrink-0 whitespace-nowrap text-base text-zinc-400">
                      {prevLabel}
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full rounded-full bg-zinc-500"
                        style={{ width: `${bars!.priorPct}%` }}
                      />
                    </div>
                    <span className="w-14 shrink-0 text-right text-base tabular-nums text-zinc-300">
                      {formatCount(sessionsMonthlyPrior!)}
                    </span>
                  </div>
                ) : (
                  <p className="text-base text-zinc-400">Baseline building</p>
                )}
              </div>
              {sessionsMeta.length > 0 ? (
                <p className="mt-2 text-base tabular-nums text-zinc-400">
                  {sessionsMeta.join(" · ")}
                </p>
              ) : null}
            </>
          )}
        </div>

        <div className="rounded-md bg-app-surface p-3.5">
          <div className="mb-3 flex min-h-7 items-center justify-between gap-2">
            <span className="text-base font-bold uppercase tracking-wider text-zinc-400">
              AI visibility &amp; sentiment
            </span>
            <MetricPill pill={aiDeltaPill(aiVisibilityDelta)} />
          </div>
          {aiVisibilityPct === null && sentimentScore === null ? (
            <p className="py-2 text-base text-zinc-400">Not tracked yet</p>
          ) : (
            <>
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <span className="w-[5.5rem] shrink-0 whitespace-nowrap text-base text-zinc-400">
                    Visibility
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className="h-full rounded-full bg-app-accent"
                      style={{ width: `${aiVisibilityPct !== null ? gaugeWidthPct(aiVisibilityPct) : 0}%` }}
                    />
                  </div>
                  <span className="w-[4.5rem] shrink-0 text-right text-base font-bold tabular-nums text-white">
                    {aiVisibilityPct !== null ? `${aiVisibilityPct}%` : "-"}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-[5.5rem] shrink-0 whitespace-nowrap text-base text-zinc-400">
                    Sentiment
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
                    <div
                      className="h-full rounded-full bg-[#22d3ee]"
                      style={{ width: `${sentimentScore !== null ? gaugeWidthPct(sentimentScore) : 0}%` }}
                    />
                  </div>
                  <span className="w-[4.5rem] shrink-0 text-right text-base font-bold tabular-nums text-white">
                    {sentimentScore !== null ? `${sentimentScore}/100` : "-"}
                  </span>
                </div>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <span className="w-[5.5rem] shrink-0" aria-hidden />
                <div className="flex flex-1 justify-between text-base tabular-nums text-zinc-400">
                  <span>0%</span>
                  <span>50%</span>
                  <span>100%</span>
                </div>
                <span className="w-[4.5rem] shrink-0" aria-hidden />
              </div>
            </>
          )}
        </div>
      </div>

      {doneTasks.length > 0 ? (() => {
        const anyHasUrl = doneTasks.some((task) => Boolean(task.url?.trim()));
        return (
          <div className="mt-3">
            <p className="mb-1.5 text-base font-bold uppercase tracking-wider text-zinc-400">Done</p>
            <ul className="divide-y divide-zinc-800 overflow-hidden rounded-md bg-black">
              {doneTasks.map((task) => {
                const url = task.url?.trim() ?? "";
                const isDoc = url ? isGoogleDocUrl(url) : false;
                const label = stripClientNamePrefix(task.text, card.name);
                return (
                  <li
                    key={task.id}
                    className="flex items-start gap-2.5 px-3.5 py-2.5 text-base leading-6 text-white"
                  >
                    <span className="shrink-0 font-bold text-app-accent" aria-hidden>✓</span>
                    {url ? (
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={isDoc ? "Open Google Doc" : "Open link"}
                        aria-label={isDoc ? `Open Google Doc: ${label}` : `Open link: ${label}`}
                        className="mt-1 inline-flex h-4 w-4 shrink-0 items-center justify-center transition-opacity hover:opacity-80"
                      >
                        {isDoc ? (
                          <GoogleDocBrandIcon className="h-4 w-4" />
                        ) : (
                          <ExternalLink className="h-4 w-4 text-app-accent" aria-hidden />
                        )}
                      </a>
                    ) : anyHasUrl ? (
                      <span className="mt-1 inline-block h-4 w-4 shrink-0" aria-hidden />
                    ) : null}
                    {url ? (
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-w-0 flex-1 text-white transition-colors hover:text-app-accent hover:underline underline-offset-2"
                      >
                        {label}
                      </a>
                    ) : (
                      <span className="min-w-0 flex-1">{label}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })() : null}

      {openTasks.length > 0 ? (() => {
        const anyHasUrl = openTasks.some((task) => Boolean(task.url?.trim()));
        return (
          <div className="mt-3">
            <p className="mb-1.5 text-base font-bold uppercase tracking-wider text-zinc-400">Up next</p>
            <ul className="divide-y divide-zinc-800 overflow-hidden rounded-md bg-black">
              {openTasks.map((task) => {
                const url = task.url?.trim() ?? "";
                const isDoc = url ? isGoogleDocUrl(url) : false;
                const label = stripClientNamePrefix(task.text, card.name);
                return (
                  <li
                    key={task.id}
                    className="flex items-start gap-2.5 px-3.5 py-2.5 text-base leading-6 text-zinc-200"
                  >
                    <span className="shrink-0 font-bold text-[#22d3ee]" aria-hidden>○</span>
                    {url ? (
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={isDoc ? "Open Google Doc" : "Open link"}
                        aria-label={isDoc ? `Open Google Doc: ${label}` : `Open link: ${label}`}
                        className="mt-1 inline-flex h-4 w-4 shrink-0 items-center justify-center transition-opacity hover:opacity-80"
                      >
                        {isDoc ? (
                          <GoogleDocBrandIcon className="h-4 w-4" />
                        ) : (
                          <ExternalLink className="h-4 w-4 text-app-accent" aria-hidden />
                        )}
                      </a>
                    ) : anyHasUrl ? (
                      <span className="mt-1 inline-block h-4 w-4 shrink-0" aria-hidden />
                    ) : null}
                    {url ? (
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-w-0 flex-1 text-zinc-200 transition-colors hover:text-app-accent hover:underline underline-offset-2"
                      >
                        {label}
                      </a>
                    ) : (
                      <span className="min-w-0 flex-1">{label}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })() : null}

      <div className="mt-3 rounded bg-app-surface px-3">
        <EditableRow
          text={card.callout}
          cardEditing={cardEditing}
          onCommit={(callout) => onChange({ ...card, callout })}
        />
      </div>
    </section>
  );
}
