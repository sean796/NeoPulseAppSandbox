import type { TeamTask, TasksFilterMode, TasksSortMode } from "@/lib/tasks-types";
import { isNeoPulseBotMember } from "@/lib/chat-neo-pulse";
import type { TeamMember } from "@/lib/teams-types";

export function filterTasks(tasks: TeamTask[], mode: TasksFilterMode): TeamTask[] {
  if (mode === "all") return tasks;
  if (mode === "completed") return tasks.filter((t) => t.status === "done");
  return tasks.filter((t) => t.status !== "done");
}

export function sortTasks(tasks: TeamTask[], mode: TasksSortMode): TeamTask[] {
  const copy = [...tasks];
  if (mode === "title") {
    copy.sort((a, b) => a.title.localeCompare(b.title));
    return copy;
  }
  if (mode === "created") {
    copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return copy;
  }
  copy.sort((a, b) => {
    const ad = a.dueDate || "9999-12-31";
    const bd = b.dueDate || "9999-12-31";
    return ad.localeCompare(bd);
  });
  return copy;
}

/** Normalized client ids for a task (multi-client + legacy single). */
export function taskSiteIds(task: Pick<TeamTask, "wordpressSiteId" | "wordpressSiteIds">): string[] {
  const ids: string[] = [];
  if (Array.isArray(task.wordpressSiteIds)) {
    for (const id of task.wordpressSiteIds) {
      const trimmed = String(id ?? "").trim();
      if (trimmed) ids.push(trimmed);
    }
  }
  const single = String(task.wordpressSiteId ?? "").trim();
  if (single) ids.push(single);
  return [...new Set(ids)];
}

/** Compact client label for list/summary rows. */
export function formatTaskClientsLabel(
  task: Pick<TeamTask, "wordpressSiteId" | "wordpressSiteIds">,
  siteOptions: Array<{ id: string; name: string }>,
  emptyLabel = "No client",
): string {
  const ids = taskSiteIds(task);
  if (ids.length === 0) return emptyLabel;
  const names = ids.map((id) => siteOptions.find((s) => s.id === id)?.name ?? id);
  if (names.length <= 2) return names.join(", ");
  return `${names[0]}, ${names[1]} +${names.length - 2}`;
}

export function filterTasksByQuery(
  tasks: TeamTask[],
  query: string,
  siteOptions: Array<{ id: string; name: string }> = [],
): TeamTask[] {
  const q = query.trim().toLowerCase();
  if (!q) return tasks;
  return tasks.filter((t) => {
    if (
      t.title.toLowerCase().includes(q) ||
      t.keyword.toLowerCase().includes(q) ||
      t.projectTitle.toLowerCase().includes(q) ||
      t.tagIds.some((tag) => tag.toLowerCase().includes(q))
    ) {
      return true;
    }
    const ids = taskSiteIds(t);
    if (ids.some((id) => id.toLowerCase().includes(q))) return true;
    return ids.some((id) => {
      const name = siteOptions.find((s) => s.id === id)?.name ?? "";
      return name.toLowerCase().includes(q);
    });
  });
}

export function formatDueDateShort(iso: string): string {
  if (!iso) return "";
  const d = iso.slice(0, 10);
  const date = new Date(`${d}T12:00:00`);
  if (Number.isNaN(date.getTime())) return d;
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export { formatDueDateTimeShort } from "@/lib/edmonton-time";

export function memberInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}

export function taskHasPulseAssignee(
  task: { assigneeIds?: number[] },
  members: TeamMember[],
): boolean {
  return (task.assigneeIds ?? []).some((userId) => {
    const member = members.find((m) => m.userId === userId);
    return member != null && isNeoPulseBotMember(member);
  });
}

export function assigneeBadgeLabel(userId: number, members: TeamMember[]): string | null {
  const member = members.find((m) => m.userId === userId);
  if (!member) return null;
  if (isNeoPulseBotMember(member)) return "PULSE";
  const name = member.displayName || member.email || "";
  if (!name.trim()) return null;
  return memberInitials(name);
}

export function assigneeBadgeIsPulse(userId: number, members: TeamMember[]): boolean {
  const member = members.find((m) => m.userId === userId);
  return member != null && isNeoPulseBotMember(member);
}
