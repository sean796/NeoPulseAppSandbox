import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import {
  compactTaskArchives,
  fetchTaskArchiveDetail,
  fetchTaskArchiveZipManifest,
  fetchTaskArchiveZipTask,
  fetchTaskArchives,
  taskArchiveZipDownloadUrl,
} from "@/lib/tasks-api";
import {
  buildArchiveCsv,
  formatByteCount,
  retentionLabel,
  savedBytes,
  type TaskArchiveSnapshot,
  type TaskArchiveSummary,
  type TaskArchiveTier,
  type TaskArchiveZipBundle,
  type TaskArchiveZipManifestItem,
} from "@/lib/tasks-archive-types";
import { TaskArchiveExpandedRow } from "@/components/manager/tasks/TaskArchiveExpandedRow";
import { Field, SelectField } from "@/ui";
import { cn } from "@/lib/utils";
import {
  STUDIO_COMPOSE_CANVAS_CLASS,
  STUDIO_COMPOSE_CARD_SHELL_CLASS,
  STUDIO_COMPOSE_CENTER_CLASS,
  STUDIO_COMPOSE_HERO_TITLE_CLASS,
  STUDIO_COMPOSE_WELL_CLASS,
  STUDIO_ROW_CLASS,
} from "@/components/overview/studio/StudioComposeCard";

const BTN =
  "inline-flex h-8 w-[7.5rem] shrink-0 items-center justify-center rounded-none bg-zinc-800 px-2 text-base font-semibold text-zinc-100 hover:bg-zinc-700 disabled:opacity-50";

export type TasksArchiveViewProps = {
  teamId: number;
  siteOptions: Array<{ id: string; name: string }>;
  onRestore: (archiveId: number) => Promise<boolean>;
  lockedSiteId?: string;
  title?: string;
};

export function TasksArchiveView({
  teamId,
  siteOptions,
  onRestore,
  lockedSiteId,
  title = "Archive",
}: TasksArchiveViewProps): React.ReactElement {
  const [archives, setArchives] = useState<TaskArchiveSummary[]>([]);
  const [zips, setZips] = useState<TaskArchiveZipBundle[]>([]);
  const [search, setSearch] = useState("");
  const [clientId, setClientId] = useState(lockedSiteId || "all");
  const [tier, setTier] = useState<TaskArchiveTier>("all");
  const [openArchiveId, setOpenArchiveId] = useState<number | null>(null);
  const [openZipId, setOpenZipId] = useState<number | null>(null);
  const [openZipTaskId, setOpenZipTaskId] = useState<number | null>(null);
  const [detail, setDetail] = useState<TaskArchiveSnapshot | null>(null);
  const [zipManifest, setZipManifest] = useState<TaskArchiveZipManifestItem[]>([]);
  const [zipSnapshot, setZipSnapshot] = useState<TaskArchiveSnapshot | null>(null);
  const [rawOpen, setRawOpen] = useState(false);
  const [busy, setBusy] = useState<"idle" | "restore" | "compact">("idle");
  const [error, setError] = useState<string | null>(null);
  const [countLabel, setCountLabel] = useState("0 archived");

  const reload = useCallback(async () => {
    const result = await fetchTaskArchives(teamId);
    if (!result.ok) {
      setError(result.error || "Could not load archive");
      setArchives([]);
      setZips([]);
      setCountLabel("0 archived");
      return;
    }
    setError(null);
    setArchives(result.archives);
    setZips(result.zips);
    setCountLabel(`${result.archives.length} archived`);
  }, [teamId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const clientOptions = useMemo(
    () => [{ value: "all", label: "All clients" }, ...siteOptions.map((site) => ({ value: site.id, label: site.name }))],
    [siteOptions],
  );

  const visibleArchives = useMemo(() => {
    const q = search.trim().toLowerCase();
    return archives.filter((row) => {
      if (clientId !== "all" && row.wordpressSiteId !== clientId && !row.wordpressSiteIds.includes(clientId)) {
        return false;
      }
      if (!q) return true;
      return row.title.toLowerCase().includes(q) || row.projectTitle.toLowerCase().includes(q);
    });
  }, [archives, clientId, search]);

  const showLive = tier === "all" || tier === "live";
  const showZips = tier === "all" || tier === "zip";

  const toggleArchive = async (archiveId: number) => {
    if (openArchiveId === archiveId) {
      setOpenArchiveId(null);
      setDetail(null);
      return;
    }
    setOpenArchiveId(archiveId);
    setOpenZipId(null);
    setZipSnapshot(null);
    const result = await fetchTaskArchiveDetail(teamId, archiveId);
    if (!result.ok || !result.archive?.snapshot) {
      setError(result.error || "Could not load archived task");
      setDetail(null);
      return;
    }
    setError(null);
    setDetail(result.archive.snapshot);
  };

  const toggleZip = async (zipId: number) => {
    if (openZipId === zipId) {
      setOpenZipId(null);
      setZipManifest([]);
      setOpenZipTaskId(null);
      setZipSnapshot(null);
      return;
    }
    setOpenZipId(zipId);
    setOpenArchiveId(null);
    setDetail(null);
    setOpenZipTaskId(null);
    setZipSnapshot(null);
    const result = await fetchTaskArchiveZipManifest(teamId, zipId);
    if (!result.ok) {
      setError(result.error || "Could not read zip bundle");
      setZipManifest([]);
      return;
    }
    setError(null);
    setZipManifest(result.tasks);
  };

  const toggleZipTask = async (zipId: number, taskId: number) => {
    if (openZipTaskId === taskId) {
      setOpenZipTaskId(null);
      setZipSnapshot(null);
      return;
    }
    setOpenZipTaskId(taskId);
    const result = await fetchTaskArchiveZipTask(teamId, zipId, taskId);
    if (!result.ok || !result.snapshot) {
      setError(result.error || "Could not read zipped task");
      setZipSnapshot(null);
      return;
    }
    setError(null);
    setZipSnapshot(result.snapshot);
  };

  const downloadCsv = () => {
    const blob = new Blob([buildArchiveCsv(visibleArchives)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "task-archive.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className={cn(STUDIO_COMPOSE_CANVAS_CLASS, "overflow-hidden")}>
      <div className={cn(STUDIO_COMPOSE_CENTER_CLASS, "min-h-0 max-w-6xl flex-1 overflow-hidden")}>
        <header className="flex h-11 shrink-0 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <h1 className={STUDIO_COMPOSE_HERO_TITLE_CLASS}>{title}</h1>
            <span className="min-w-[8rem] truncate text-base tabular-nums text-muted-foreground">{countLabel}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" className={BTN} onClick={downloadCsv}>
              CSV
            </button>
            <button
              type="button"
              className={BTN}
              disabled={busy !== "idle"}
              onClick={() => {
                setBusy("compact");
                void compactTaskArchives(teamId)
                  .then((result) => {
                    if (!result.ok) {
                      setError(result.error || "Could not compact archives");
                      return;
                    }
                    return reload();
                  })
                  .finally(() => setBusy("idle"));
              }}
            >
              {busy === "compact" ? "Compacting" : "Compact"}
            </button>
          </div>
        </header>

        <div className="flex h-10 shrink-0 items-center gap-2">
          <Field
            size="grow"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search archived tasks..."
            aria-label="Search archived tasks"
          />
          {lockedSiteId ? null : (
            <SelectField
              placeholder="All clients"
              value={clientId}
              onValueChange={setClientId}
              options={clientOptions}
              width="md"
            />
          )}
          <SelectField
            placeholder="Retention"
            value={tier}
            onValueChange={(value) => setTier(value as TaskArchiveTier)}
            options={[
              { value: "all", label: "All archives" },
              { value: "live", label: "Live 1 year" },
              { value: "zip", label: "Zipped 1 year+" },
            ]}
            width="md"
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className={STUDIO_COMPOSE_CARD_SHELL_CLASS}>
            <div className="flex h-8 items-center px-4 text-base text-red-400" aria-live="polite">
              {error ?? ""}
            </div>
            {showLive ? (
              <div className={STUDIO_COMPOSE_WELL_CLASS}>
                {visibleArchives.length === 0 ? (
                  <p className="text-base text-muted-foreground">No live archived tasks.</p>
                ) : (
                  visibleArchives.map((row) => {
                    const open = openArchiveId === row.id;
                    return (
                      <div key={row.id} className="flex flex-col gap-2">
                        <div className={cn(STUDIO_ROW_CLASS, "justify-between")}>
                          <button
                            type="button"
                            className="flex min-w-0 flex-1 items-center gap-2 text-left"
                            onClick={() => void toggleArchive(row.id)}
                          >
                            {open ? (
                              <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
                            ) : (
                              <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
                            )}
                            <span className="min-w-0 truncate text-base font-semibold text-zinc-100">{row.title}</span>
                          </button>
                          <span className="w-[8rem] shrink-0 text-right text-base tabular-nums text-muted-foreground">
                            {retentionLabel(row.daysRemaining)}
                          </span>
                          <span className="w-[6.5rem] shrink-0 text-right text-base tabular-nums text-muted-foreground">
                            {row.archivedAt.slice(0, 10)}
                          </span>
                          <button
                            type="button"
                            className={BTN}
                            disabled={busy !== "idle"}
                            onClick={() => {
                              setBusy("restore");
                              void onRestore(row.id)
                                .then((ok) => {
                                  if (ok) {
                                    setOpenArchiveId(null);
                                    setDetail(null);
                                    return reload();
                                  }
                                  return undefined;
                                })
                                .finally(() => setBusy("idle"));
                            }}
                          >
                            {busy === "restore" ? "Restoring" : "Restore"}
                          </button>
                        </div>
                        {open && detail ? (
                          <TaskArchiveExpandedRow teamId={teamId} snapshot={detail} showRaw={rawOpen} />
                        ) : null}
                        {open ? (
                          <button type="button" className={BTN} onClick={() => setRawOpen((prev) => !prev)}>
                            {rawOpen ? "Hide JSON" : "Show JSON"}
                          </button>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </div>
            ) : null}

            {showZips ? (
              <div className={STUDIO_COMPOSE_WELL_CLASS}>
                <p className="text-base font-semibold text-zinc-200">Zipped bundles</p>
                {zips.length === 0 ? (
                  <p className="text-base text-muted-foreground">No zipped archive bundles yet.</p>
                ) : (
                  zips.map((bundle) => {
                    const open = openZipId === bundle.id;
                    return (
                      <div key={bundle.id} className="flex flex-col gap-2">
                        <div className={cn(STUDIO_ROW_CLASS, "justify-between")}>
                          <button
                            type="button"
                            className="flex min-w-0 flex-1 items-center gap-2 text-left"
                            onClick={() => void toggleZip(bundle.id)}
                          >
                            {open ? (
                              <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
                            ) : (
                              <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
                            )}
                            <span className="text-base font-semibold text-zinc-100">
                              {bundle.periodKey} · {bundle.scopeKey}
                            </span>
                          </button>
                          <span className="w-[4rem] shrink-0 text-right text-base tabular-nums text-muted-foreground">
                            {bundle.taskCount}
                          </span>
                          <span className="w-[7.5rem] shrink-0 text-right text-base tabular-nums text-muted-foreground">
                            {formatByteCount(savedBytes(bundle))} saved
                          </span>
                          <a href={taskArchiveZipDownloadUrl(teamId, bundle.id)} className={BTN} download>
                            Download
                          </a>
                        </div>
                        {open
                          ? zipManifest.map((item) => (
                              <div key={item.taskId} className="flex flex-col gap-2 pl-4">
                                <button
                                  type="button"
                                  className={cn(STUDIO_ROW_CLASS, "w-full text-left")}
                                  onClick={() => void toggleZipTask(bundle.id, item.taskId)}
                                >
                                  <span className="text-base text-zinc-100">{item.title}</span>
                                  <span className="ml-auto text-base tabular-nums text-muted-foreground">
                                    {item.archivedAt.slice(0, 10)}
                                  </span>
                                </button>
                                {openZipTaskId === item.taskId && zipSnapshot ? (
                                  <TaskArchiveExpandedRow teamId={teamId} snapshot={zipSnapshot} showRaw={rawOpen} />
                                ) : null}
                              </div>
                            ))
                          : null}
                      </div>
                    );
                  })
                )}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
