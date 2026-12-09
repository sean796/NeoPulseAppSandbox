import { CheckCircle2, Circle, ExternalLink } from "lucide-react";
import type { WhiteLabelClientTask, WhiteLabelTaskStat } from "@/lib/white-label-report/white-label-report-types";
import {
  formatTaskStatDelta,
  formatTaskStatRange,
  formatTaskStatValue,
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

const TREND_CLASS: Record<TaskStatTrend, string> = {
  improved: "text-[#84bd00]",
  regressed: "text-red-400",
  flat: "text-zinc-400",
  pending: "text-zinc-400",
};

function DocLink({ docUrl }: { docUrl?: string | null }) {
  if (!docUrl) return null;
  return (
    <a
      href={docUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex shrink-0 items-center gap-1 font-medium text-[#84bd00] underline underline-offset-4 hover:opacity-80"
    >
      Report Doc
      <ExternalLink className="h-4 w-4 shrink-0" aria-hidden />
    </a>
  );
}

function TaskStatusIcon({ isDone }: { isDone: boolean }) {
  return isDone ? (
    <CheckCircle2 className="h-5 w-5 shrink-0 text-[#84bd00]" aria-hidden />
  ) : (
    <Circle className="h-5 w-5 shrink-0 text-zinc-500" aria-hidden />
  );
}

function TaskStatTile({ task, stat }: { task: WhiteLabelClientTask; stat: WhiteLabelTaskStat }) {
  const isDone = task.status === "done";
  const delta = formatTaskStatDelta(stat);
  const trend = taskStatTrend(stat);
  return (
    <article className="flex flex-col gap-3 bg-zinc-900 p-4 text-base">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <TaskStatusIcon isDone={isDone} />
          <div className="min-w-0">
            <p
              className={
                isDone
                  ? "line-clamp-2 font-medium text-zinc-500 line-through"
                  : "line-clamp-2 font-medium text-zinc-100"
              }
            >
              {task.title}
            </p>
            <p className="truncate text-zinc-400">{stat.label}</p>
          </div>
        </div>
        <DocLink docUrl={task.docUrl} />
      </div>
      <div className="flex items-end justify-between gap-3">
        <span className="text-3xl font-semibold tabular-nums text-white">
          {stat.current ? formatTaskStatValue(stat, stat.current.value) : "—"}
        </span>
        <span className={`tabular-nums font-medium ${TREND_CLASS[trend]}`}>{delta ?? ""}</span>
      </div>
      <p className="tabular-nums text-zinc-400">
        Baseline {formatTaskStatValue(stat, stat.baseline.value)} ·{" "}
        {formatTaskStatRange(stat.baseline.windowStart, stat.baseline.windowEnd)}
      </p>
      <p className="tabular-nums text-zinc-400">
        {stat.inWindow
          ? `${formatTaskStatRange(stat.window.startDate, stat.window.endDate)} · Day ${stat.daysElapsed}`
          : "Not in this report period"}
      </p>
      <p className="text-zinc-400">{stat.goalText}</p>
    </article>
  );
}

function TaskRow({ task }: { task: WhiteLabelClientTask }) {
  const isDone = task.status === "done";
  const dateLabel = formatShortDate(task.dueDate || task.updatedAt);
  return (
    <li className="flex items-center justify-between gap-3 px-4 py-3 text-base">
      <div className="flex min-w-0 items-center gap-3">
        <TaskStatusIcon isDone={isDone} />
        <span
          className={
            isDone
              ? "truncate font-medium text-zinc-500 line-through"
              : "truncate font-medium text-zinc-100"
          }
        >
          {task.title}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {dateLabel ? <span className="text-base tabular-nums text-zinc-400">{dateLabel}</span> : null}
        <DocLink docUrl={task.docUrl} />
      </div>
    </li>
  );
}

export function WhiteLabelTasksSection({ tasks }: { tasks: WhiteLabelClientTask[] }) {
  const openTasks = tasks.filter((t) => t.status !== "done");
  const doneTasks = tasks.filter((t) => t.status === "done");
  const statTasks = tasks.flatMap((task) => (task.stat ? [{ task, stat: task.stat }] : []));
  const plainTasks = tasks.filter((t) => !t.stat);

  if (tasks.length === 0) {
    return (
      <section className="bg-zinc-900 px-5 py-6 text-base text-zinc-400">
        No tasks recorded for this client yet.
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3 border-l-2 border-[#84bd00] pl-3">
        <h2 className="text-base font-bold uppercase tracking-wider text-white">
          Tasks &amp; Deliverables
        </h2>
        <span className="text-base tabular-nums text-zinc-400">
          {openTasks.length} active · {doneTasks.length} completed
        </span>
      </div>

      {statTasks.length > 0 ? (
        <div className="grid gap-3 md:grid-cols-2">
          {statTasks.map(({ task, stat }) => (
            <TaskStatTile key={task.id} task={task} stat={stat} />
          ))}
        </div>
      ) : null}

      {plainTasks.length > 0 ? (
        <div className="bg-zinc-900">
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
