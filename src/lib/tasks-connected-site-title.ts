/** Drop a leading connected site name from a task title. */
export function stripConnectedSiteTaskTitle(siteName: string, title: string): string {
  const name = siteName.trim();
  const raw = title.trim();
  if (!name || !raw) return raw;
  const prefix = `${name}:`;
  if (!raw.toLowerCase().startsWith(prefix.toLowerCase())) return raw;
  const rest = raw.slice(prefix.length).trim();
  return rest || raw;
}

export function legacyConnectedSiteTaskTitle(siteName: string, title: string): string {
  const task = stripConnectedSiteTaskTitle(siteName, title).slice(0, 180);
  const name = siteName.trim();
  if (!name || !task) return task;
  return `${name}: ${task}`.slice(0, 180);
}
