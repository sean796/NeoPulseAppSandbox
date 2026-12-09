import { CheckCircle2, Circle, ExternalLink } from "lucide-react";
import type { WhiteLabelClientTask } from "@/lib/white-label-report/white-label-report-types";

function formatShortDate(raw?: string): string {
  const s = (raw || "").trim();
  if (!s) return "";
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s.slice(0, 10);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function WhiteLabelTasksSection({ tasks }: { tasks: WhiteLabelClientTask[] }) {
  const openTasks = tasks.filter((t) => t.status !== "done");
  const doneTasks = tasks.filter((t) => t.status === "done");

  if (tasks.length === 0) {
    return (
      <section className="rounded bg-white px-5 py-6 text-base text-zinc-600">
        No tasks recorded for this client yet.
      </section>
    );
  }

  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between gap-3 border-l-2 border-[#84bd00] pl-3">
        <h2 className="text-base font-bold uppercase tracking-wider text-zinc-900">
          Tasks &amp; Deliverables
        </h2>
        <span className="text-base tabular-nums text-zinc-500">
          {openTasks.length} active · {doneTasks.length} completed
        </span>
      </div>

      <div className="rounded bg-white">
        <ul className="divide-y divide-zinc-200">
          {tasks.map((task) => {
            const isDone = task.status === "done";
            const dateLabel = formatShortDate(task.dueDate || task.updatedAt);
            return (
              <li
                key={task.id}
                className="flex items-center justify-between gap-3 px-4 py-3 text-base"
              >
                <div className="flex min-w-0 items-center gap-3">
                  {isDone ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-[#84bd00]" aria-hidden />
                  ) : (
                    <Circle className="h-5 w-5 shrink-0 text-zinc-400" aria-hidden />
                  )}
                  <span
                    className={
                      isDone
                        ? "truncate font-medium text-zinc-500 line-through"
                        : "truncate font-medium text-zinc-900"
                    }
                  >
                    {task.title}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  {dateLabel ? (
                    <span className="text-base tabular-nums text-zinc-500">{dateLabel}</span>
                  ) : null}
                  {task.docUrl ? (
                    <a
                      href={task.docUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[#5c8600] underline underline-offset-4 hover:opacity-80"
                    >
                      Report Doc
                      <ExternalLink className="h-4 w-4 shrink-0" aria-hidden />
                    </a>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
