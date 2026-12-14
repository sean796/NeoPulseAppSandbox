import type { WordPressSite } from "@/components/integrations/types";
import { sharedRosterSites } from "@/lib/integrations/shared-roster-sites";
import { stripConnectedSiteTaskTitle } from "@/lib/tasks-connected-site-title";
import type { TeamTask } from "@/lib/tasks-types";
import { wordpressSiteMenuDisplayName } from "@/lib/wordpress-site-display-name";

export type ReportingTaskSummaryRow = {
  id: number;
  title: string;
  done: boolean;
  googleDocUrl: string | null;
};

export type ReportingTaskSummaryClient = {
  siteId: string;
  siteName: string;
  tasks: ReportingTaskSummaryRow[];
};

function taskAttachedToSite(task: TeamTask, siteId: string): boolean {
  const ids = new Set<string>();
  if (task.wordpressSiteId) ids.add(task.wordpressSiteId);
  for (const id of task.wordpressSiteIds ?? []) {
    if (id) ids.add(id);
  }
  return ids.has(siteId);
}

export function googleDocUrlForTask(task: TeamTask): string | null {
  const fromLinks = task.links?.find((entry) => entry.url.includes("docs.google.com"))?.url?.trim();
  return fromLinks || null;
}

function sortTaskRows(tasks: TeamTask[]): TeamTask[] {
  const open: TeamTask[] = [];
  const done: TeamTask[] = [];
  for (const task of tasks) {
    if (task.status === "done") done.push(task);
    else open.push(task);
  }
  return [...open, ...done];
}

export function groupReportingTaskSummaryClients(
  sites: WordPressSite[],
  tasks: TeamTask[],
): ReportingTaskSummaryClient[] {
  const roster = sharedRosterSites(sites)
    .slice()
    .sort((a, b) =>
      wordpressSiteMenuDisplayName(a).localeCompare(wordpressSiteMenuDisplayName(b), undefined, {
        sensitivity: "base",
      }),
    );
  const live = tasks.filter((task) => !task.archivedAt);
  return roster.map((site) => {
    const siteName = wordpressSiteMenuDisplayName(site);
    const attached = sortTaskRows(live.filter((task) => taskAttachedToSite(task, site.id)));
    return {
      siteId: site.id,
      siteName,
      tasks: attached.map((task) => ({
        id: task.id,
        title: stripConnectedSiteTaskTitle(siteName, task.title),
        done: task.status === "done",
        googleDocUrl: googleDocUrlForTask(task),
      })),
    };
  });
}
