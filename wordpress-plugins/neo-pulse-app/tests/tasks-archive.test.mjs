import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function readPhp(relativePath) {
  return readFileSync(join(root, relativePath), "utf8");
}

describe("task archive", () => {
  it("creates archive and zip tables and task archived_at", () => {
    const store = readPhp("includes/tasks/class-tasks-store.php");
    const archive = readPhp("includes/tasks/class-task-archive-store.php");
    expect(store).toContain("archived_at datetime DEFAULT NULL");
    expect(store).toContain("Neo_Pulse_App_Task_Archive_Store::install_tables()");
    expect(archive).toContain("neo_pulse_team_task_archives");
    expect(archive).toContain("neo_pulse_team_task_archive_zips");
    expect(archive).toContain("snapshot_json");
    expect(archive).toContain("RETENTION_DAYS = 365");
  });

  it("excludes archived tasks from active lists, search, and repo sync", () => {
    const crud = readPhp("includes/tasks/trait-tasks-store-crud.php");
    const queries = readPhp("includes/tasks/trait-tasks-store-queries-triggers.php");
    const sync = readPhp("includes/tasks/class-tasks-repo-sync.php");
    expect(crud).toContain("archived_at IS NULL");
    expect(queries).toContain("t.archived_at IS NULL");
    expect(queries).toContain("AND archived_at IS NULL");
    expect(sync).toContain("AND archived_at IS NULL");
    const report = readPhp("includes/organic-dashboard/class-organic-dashboard-white-label.php");
    expect(report).toContain("AND archived_at IS NULL");
  });

  it("auto-archives done tasks after the tracking phase, keeps them a year, and scopes report archive by site", () => {
    const store = readPhp("includes/tasks/class-task-archive-store.php");
    const cron = readPhp("includes/tasks/class-task-archive-cron.php");
    const handlers = readPhp("includes/tasks/class-task-archive-route-handlers.php");
    expect(store).toContain("archive_completed_for_site");
    expect(store).toContain("archive_completed_all_teams");
    expect(store).toContain("completed_task_still_in_phase");
    expect(store).toContain("BASELINE_DAYS");
    expect(cron).toContain("archive_completed_all_teams()");
    expect(handlers).toContain("archive_completed_for_site");
  });

  it("registers archive routes, visibility checks, and the daily compact cron", () => {
    const loader = readPhp("includes/class-neo-pulse-app-loader.php");
    const routes = readPhp("includes/tasks/class-tasks-route-handlers.php");
    const handlers = readPhp("includes/tasks/class-task-archive-route-handlers.php");
    const cron = readPhp("includes/tasks/class-task-archive-cron.php");
    expect(loader).toContain("class-task-archive-store.php");
    expect(loader).toContain("class-task-archive-zip.php");
    expect(loader).toContain("class-task-archive-cron.php");
    expect(loader).toContain("Neo_Pulse_App_Task_Archive_Cron::init()");
    expect(routes).toContain("Neo_Pulse_App_Task_Archive_Route_Handlers::dispatch");
    expect(handlers).toContain("'archive'");
    expect(handlers).toContain("archive/compact");
    expect(handlers).toContain("task_visible_to_user");
    expect(cron).toContain("neo_pulse_app_task_archive_compact");
    expect(cron).toContain("daily");
  });

  it("fails zip compaction without ZipArchive and never purges before a verified zip", () => {
    const zip = readPhp("includes/tasks/class-task-archive-zip.php");
    expect(zip).toContain("class_exists( 'ZipArchive' )");
    expect(zip).toContain("PHP ZipArchive is not available");
    expect(zip).toContain(".tmp");
    expect(zip).toContain("filesize( $temp_abs ) <= 0");
    expect(zip).toContain("rename( $temp_abs, $final_abs )");
    const insertAt = zip.indexOf("$wpdb->insert");
    const purgeAt = zip.indexOf("purge_compacted_task");
    expect(insertAt).toBeGreaterThan(-1);
    expect(purgeAt).toBeGreaterThan(insertAt);
    const store = readPhp("includes/tasks/class-task-archive-store.php");
    expect(store).toContain("'shared'");
    expect(store).toContain("private-u");
  });
});
