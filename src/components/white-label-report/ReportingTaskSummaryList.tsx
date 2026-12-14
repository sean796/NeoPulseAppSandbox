import { useEffect, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { GoogleDocBrandIcon } from "@/components/shared/GoogleDocBrandIcon";
import { useTeam } from "@/contexts/TeamContext";
import { useWordPressSites } from "@/hooks/use-wordpress-sites";
import {
  readCachedTeamTasks,
  writeCachedTeamTasks,
} from "@/lib/reporting/client-report-team-tasks-cache";
import { groupReportingTaskSummaryClients } from "@/lib/reporting/reporting-task-summary-list";
import { fetchAllTeamTasks } from "@/lib/tasks-api";
import type { TeamTask } from "@/lib/tasks-types";

type ReportingTaskSummaryListProps = {
  onSelectSite: (siteId: string) => void;
};

export function ReportingTaskSummaryList({ onSelectSite }: ReportingTaskSummaryListProps) {
  const { sites } = useWordPressSites();
  const { activeTeam, loading: teamLoading } = useTeam();
  const teamId = activeTeam?.id ?? null;
  const cachedOnMount = teamId ? readCachedTeamTasks(teamId) : null;
  const [tasks, setTasks] = useState<TeamTask[] | null>(cachedOnMount);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!teamId) {
      if (!teamLoading) {
        setTasks([]);
        setError("No team selected.");
      }
      return;
    }
    let cancelled = false;
    const cached = readCachedTeamTasks(teamId);
    if (cached) {
      setTasks(cached);
      setError(null);
    }
    fetchAllTeamTasks(teamId)
      .then((all) => {
        if (cancelled) return;
        setTasks(all);
        writeCachedTeamTasks(teamId, all);
        setError(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : "Could not load team tasks.";
        setError(message);
        if (!cached) setTasks(null);
      });
    return () => {
      cancelled = true;
    };
  }, [teamId, teamLoading]);

  const clients = useMemo(
    () => groupReportingTaskSummaryClients(sites, tasks ?? []),
    [sites, tasks],
  );
  const tasksKnown = tasks !== null;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-black">
      <div className="flex h-11 shrink-0 items-center px-4">
        <p
          className="min-h-7 w-full truncate text-base text-muted-foreground"
          role={error ? "alert" : "status"}
        >
          {error ?? " "}
        </p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-scroll [scrollbar-gutter:stable]">
        {clients.length === 0 ? (
          <p className="px-4 py-3 text-base text-muted-foreground">No clients.</p>
        ) : (
          clients.map((client) => (
            <section key={client.siteId} className="px-4 py-3">
              <button
                type="button"
                onClick={() => onSelectSite(client.siteId)}
                className="mb-2 h-8 max-w-full truncate rounded-full bg-ui-field px-3 text-left text-base font-medium text-white"
              >
                {client.siteName}
              </button>
              {!tasksKnown ? (
                <p className="min-h-8 text-base text-muted-foreground"> </p>
              ) : client.tasks.length === 0 ? (
                <p className="min-h-8 text-base text-muted-foreground">No tasks for this client.</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {client.tasks.map((task) => (
                    <li
                      key={`${client.siteId}-${task.id}`}
                      className="flex min-h-8 items-center gap-2"
                    >
                      {task.done ? (
                        <Check className="h-4 w-4 shrink-0 text-[#84bd00]" aria-hidden />
                      ) : (
                        <span className="h-4 w-4 shrink-0" aria-hidden />
                      )}
                      <span
                        className={`min-w-0 flex-1 truncate text-base ${
                          task.done ? "text-zinc-400 line-through" : "text-white"
                        }`}
                      >
                        {task.title}
                      </span>
                      {task.googleDocUrl ? (
                        <a
                          href={task.googleDocUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Google Doc"
                          aria-label={`Google Doc for ${task.title}`}
                          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-ui-field"
                        >
                          <GoogleDocBrandIcon className="h-5 w-5" />
                        </a>
                      ) : (
                        <span className="h-7 w-7 shrink-0" aria-hidden />
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))
        )}
      </div>
    </div>
  );
}
