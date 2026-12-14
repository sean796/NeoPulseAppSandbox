import { useId, useState } from "react";
import { CheckCircle2, ChevronDown, Circle } from "lucide-react";
import { GoogleDocBrandIcon } from "@/components/shared/GoogleDocBrandIcon";
import type {
  WhiteLabelClientTask,
  WhiteLabelTaskStat,
} from "@/lib/white-label-report/white-label-report-types";
import {
  formatTaskStatDelta,
  formatTaskStatRange,
  formatTaskStatValue,
  shortTaskStatTarget,
  taskPageMetricChips,
  taskStatBarWidths,
  taskStatSourceLabel,
  taskStatTrend,
  type TaskStatTrend,
} from "@/lib/white-label-report/white-label-task-stat";

function formatShortDate(raw?: string): string {
  const s = (raw || "").trim();
  if (!s) return "";
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s.slice(0, 10);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

type AccentPalette = {
  border: string;
  bar: string;
  spark: string;
  pillBg: string;
  pillText: string;
};

const TREND_PALETTE: Record<TaskStatTrend, AccentPalette> = {
  improved: {
    border: "#84bd00",
    bar: "#84bd00",
    spark: "#84bd00",
    pillBg: "rgba(132, 189, 0, 0.16)",
    pillText: "#a3e635",
  },
  regressed: {
    border: "#ef4444",
    bar: "#ef4444",
    spark: "#ef4444",
    pillBg: "rgba(239, 68, 68, 0.16)",
    pillText: "#f87171",
  },
  flat: {
    border: "#22d3ee",
    bar: "#22d3ee",
    spark: "#22d3ee",
    pillBg: "rgba(34, 211, 238, 0.14)",
    pillText: "#67e8f9",
  },
  pending: {
    border: "#52525b",
    bar: "#71717a",
    spark: "#71717a",
    pillBg: "rgba(113, 113, 122, 0.2)",
    pillText: "#a1a1aa",
  },
};

function DocLink({ docUrl }: { docUrl?: string | null }) {
  if (!docUrl) return null;
  return (
    <a
      href={docUrl}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      title="Google Doc"
      aria-label="Google Doc"
      className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-black hover:bg-zinc-950"
    >
      <GoogleDocBrandIcon className="h-5 w-5" />
    </a>
  );
}

function TaskStatusIcon({ isDone }: { isDone: boolean }) {
  return isDone ? (
    <CheckCircle2 className="h-5 w-5 shrink-0 text-[#84bd00]" aria-hidden />
  ) : (
    <Circle className="h-5 w-5 shrink-0 text-[#22d3ee]" aria-hidden />
  );
}

function MiniSparkline({
  points,
  color,
  invert,
}: {
  points: number[];
  color: string;
  invert: boolean;
}) {
  const gradId = useId();
  if (points.length < 2) return null;
  const w = 112;
  const h = 34;
  const pad = 3;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min;

  const coords = points.map((v, i) => {
    const x = pad + (i / (points.length - 1)) * (w - pad * 2);
    const norm = span === 0 ? 0.5 : (v - min) / span;
    const yRatio = invert ? norm : 1 - norm;
    const y = pad + yRatio * (h - pad * 2);
    return { x, y };
  });

  const linePath = coords.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${h} L${coords[0].x.toFixed(1)},${h} Z`;
  const last = coords[coords.length - 1];

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      className="shrink-0 overflow-visible"
      aria-hidden
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.32" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={last.x} cy={last.y} r="3" fill={color} />
    </svg>
  );
}

function TaskStatTile({
  task,
  stat,
  open,
  onToggle,
}: {
  task: WhiteLabelClientTask;
  stat: WhiteLabelTaskStat;
  open: boolean;
  onToggle: () => void;
}) {
  const isDone = task.status === "done";
  const delta = formatTaskStatDelta(stat);
  const trend = taskStatTrend(stat);
  const palette = TREND_PALETTE[trend];
  const bars = taskStatBarWidths(stat);
  const sourceLabel = taskStatSourceLabel(stat.source);
  const targetShort = shortTaskStatTarget(stat.target);
  const sparkPoints = Array.isArray(stat.sparkline) ? stat.sparkline : [];
  const pageChips = taskPageMetricChips(stat.pageMetrics);
  const metricTitle = stat.label.split("·")[0]?.trim() || stat.metric;
  const currentText = stat.current ? formatTaskStatValue(stat, stat.current.value) : "—";

  const pillText =
    trend === "pending"
      ? "Pending window"
      : trend === "flat"
        ? "On baseline"
        : delta ?? "Tracking";

  return (
    <article
      className="rounded-md bg-[#141416] text-base transition-colors hover:bg-[#1a1a1e]"
      style={{ borderLeft: `4px solid ${palette.border}` }}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full flex-col gap-2 px-4 py-3 text-left"
      >
        <div className="flex w-full items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <TaskStatusIcon isDone={isDone} />
            <span className="truncate font-semibold text-white">{task.title}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            <DocLink docUrl={task.docUrl} />
            <ChevronDown
              className={`h-5 w-5 shrink-0 text-zinc-400 transition-transform ${open ? "rotate-180" : ""}`}
              aria-hidden
            />
          </div>
        </div>

        <div className="flex w-full flex-wrap items-center justify-between gap-2 pl-7 tabular-nums">
          <div className="flex min-w-0 items-center gap-2">
            <span className="inline-flex shrink-0 items-center rounded bg-zinc-800 px-2 py-0.5 text-base font-medium text-zinc-300">
              {sourceLabel}
            </span>
            <span className="truncate text-base text-zinc-400" title={stat.target}>
              {targetShort}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            <span className="text-base text-zinc-400">{metricTitle}</span>
            <span className="font-bold text-white">{currentText}</span>
            <span
              className="inline-flex items-center rounded px-2 py-0.5 text-base font-semibold"
              style={{ background: palette.pillBg, color: palette.pillText }}
            >
              {pillText}
            </span>
          </div>
        </div>
      </button>

      {open ? (
        <div className="space-y-3 px-4 pb-4 pt-1">
          <div className="rounded bg-zinc-900/90 px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 flex-wrap items-baseline gap-2.5 tabular-nums">
                <span className="font-medium text-zinc-400">{metricTitle}</span>
                <span className="text-2xl font-bold text-white">{currentText}</span>
                <span
                  className="inline-flex items-center rounded px-2 py-0.5 font-semibold tabular-nums"
                  style={{ background: palette.pillBg, color: palette.pillText }}
                >
                  {pillText}
                </span>
              </div>
              <MiniSparkline
                points={sparkPoints}
                color={palette.spark}
                invert={stat.lowerIsBetter}
              />
            </div>

            {pageChips.length > 0 ? (
              <div className="mt-3 grid grid-cols-2 gap-2 tabular-nums sm:grid-cols-4">
                {pageChips.map((chip) => (
                  <div key={chip.label} className="rounded bg-zinc-800 px-2.5 py-1.5">
                    <div className="text-zinc-400">{chip.label}</div>
                    <div className="font-bold text-white">{chip.value}</div>
                  </div>
                ))}
              </div>
            ) : stat.pageMetrics && !stat.pageMetrics.inSearch ? (
              <p className="mt-3 text-zinc-400">No search data for this page in the window yet.</p>
            ) : null}

            <div className="mt-3 space-y-2 tabular-nums">
              <div className="flex items-center gap-2.5">
                <span className="w-12 shrink-0 text-zinc-300">Now</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${bars.nowPct}%`, background: palette.bar }}
                  />
                </div>
                <span className="w-20 shrink-0 text-right font-bold text-white">
                  {currentText}
                </span>
              </div>
              <div className="flex items-center gap-2.5 text-zinc-400">
                <span className="w-12 shrink-0">Base</span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-zinc-600"
                    style={{ width: `${bars.basePct}%` }}
                  />
                </div>
                <span className="w-20 shrink-0 text-right">
                  {formatTaskStatValue(stat, stat.baseline.value)}
                </span>
              </div>
            </div>

            {(() => {
              const linkMap = new Map<string, string>();
              for (const l of task.links ?? []) {
                if (l.url) linkMap.set(l.url, l.label || shortTaskStatTarget(l.url));
              }
              for (const url of stat.targets ?? []) {
                if (url && !linkMap.has(url)) linkMap.set(url, shortTaskStatTarget(url));
              }
              const entries = Array.from(linkMap.entries());
              if (entries.length === 0) return null;
              return (
                <ul className="mt-3 space-y-1 border-t border-zinc-800 pt-2.5">
                  {entries.map(([url, label]) => (
                    <li key={url} className="flex items-center justify-between gap-2 truncate">
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="truncate text-base text-zinc-300 transition-colors hover:text-[#a3e635]"
                        title={url}
                      >
                        {label}
                      </a>
                      {label !== shortTaskStatTarget(url) ? (
                        <span className="shrink-0 text-base text-zinc-500">
                          {shortTaskStatTarget(url)}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              );
            })()}
          </div>

          <div
            className="flex flex-col gap-1 bg-black/50 px-3.5 py-2.5"
            style={{ borderLeft: `2px solid ${palette.border}` }}
          >
            <p className="text-zinc-200">{stat.goalText}</p>
            <div className="flex flex-wrap items-center justify-between gap-2 tabular-nums text-zinc-400">
              <span>
                {stat.inWindow
                  ? `${formatTaskStatRange(stat.window.startDate, stat.window.endDate)} (${stat.window.days}d)`
                  : `Baseline ${formatTaskStatRange(stat.baseline.windowStart, stat.baseline.windowEnd)}`}
              </span>
              <span>
                {stat.current?.details ? `${stat.current.details} · ` : ""}Day {stat.daysElapsed}
              </span>
            </div>
          </div>
        </div>
      ) : null}
    </article>
  );
}

function TaskRow({ task }: { task: WhiteLabelClientTask }) {
  const isDone = task.status === "done";
  const dateLabel = formatShortDate(task.dueDate || task.updatedAt);
  const links = Array.isArray(task.links) ? task.links.filter((l) => Boolean(l.url)) : [];
  return (
    <li className="flex flex-col gap-2 px-4 py-3 text-base">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <TaskStatusIcon isDone={isDone} />
          <span className="truncate font-medium text-zinc-100">{task.title}</span>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          {dateLabel ? <span className="text-base tabular-nums text-zinc-400">{dateLabel}</span> : null}
          <DocLink docUrl={task.docUrl} />
        </div>
      </div>
      {links.length > 0 ? (
        <ul className="space-y-1 pl-8">
          {links.map((l) => (
            <li key={l.url} className="truncate">
              <a
                href={l.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-base text-zinc-300 transition-colors hover:text-[#a3e635]"
                title={l.url}
              >
                {l.label || shortTaskStatTarget(l.url)}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}

export function WhiteLabelTasksSection({ tasks }: { tasks: WhiteLabelClientTask[] }) {
  const [openIds, setOpenIds] = useState<Set<number>>(() => new Set());
  const openTasks = tasks.filter((t) => t.status !== "done");
  const doneTasks = tasks.filter((t) => t.status === "done");
  const statTasks = tasks.flatMap((task) => (task.stat ? [{ task, stat: task.stat }] : []));
  const plainTasks = tasks.filter((t) => !t.stat);

  const toggleTask = (id: number) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (tasks.length === 0) {
    return (
      <section className="rounded-md bg-[#141416] px-5 py-6 text-base text-zinc-400">
        No tasks recorded for this client yet.
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3 border-l-2 border-[#84bd00] pl-3">
        <h2 className="text-base font-bold uppercase tracking-wider text-[var(--wl-ink)]">
          Tasks &amp; Deliverables
        </h2>
        <span className="text-base tabular-nums text-[var(--wl-ink)]">
          {openTasks.length} active · {doneTasks.length} completed
        </span>
      </div>

      {statTasks.length > 0 ? (
        <div className="space-y-2">
          {statTasks.map(({ task, stat }) => (
            <TaskStatTile
              key={task.id}
              task={task}
              stat={stat}
              open={openIds.has(task.id)}
              onToggle={() => toggleTask(task.id)}
            />
          ))}
        </div>
      ) : null}

      {plainTasks.length > 0 ? (
        <div className="rounded-md bg-[#141416]">
          <ul className="divide-y divide-zinc-800">
            {plainTasks.map((task) => (
              <TaskRow key={task.id} task={task} />
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
