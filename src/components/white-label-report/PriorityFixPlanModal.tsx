import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, ArrowLeft, Check, RefreshCw, Wand2 } from "lucide-react";
import { Button } from "@/ui";
import { GoogleDocBrandIcon } from "@/components/shared/GoogleDocBrandIcon";
import { ExecutionPlanSplashOverlay } from "@/components/white-label-report/ExecutionPlanSplashOverlay";
import type { NeoMcpPageEditRow } from "@/lib/agent-runs-types";
import type { PriorityFix } from "@/lib/reporting/reporting-overview-brief";
import { resolveAbsoluteUrl } from "@/lib/reporting/build-priority-fix-execution";
import { markdownToHtml } from "@/lib/markdown-to-html";
import {
  getOrGenerateDetailedFixPlan,
  type DetailedFixPlan,
  type DetailedFixPlanResult,
  type FixPlanTodo,
} from "@/lib/reporting/reporting-fix-plan";
import {
  toneMeta,
  type TaskSummaryClientCard,
} from "@/lib/task-summary-email/task-summary-email-types";

export type SelectedFixModalTarget = {
  card: TaskSummaryClientCard;
  fix: PriorityFix;
  taskKey: string;
};

type TaskState = "idle" | "saving" | "saved" | "error";

const STAT_TOKEN = /(\d[\d,]*(?:\.\d+)?%?)/g;

function withBoldStats(text: string) {
  return text.split(STAT_TOKEN).map((part, index) =>
    index % 2 === 1 ? (
      <strong key={index} className="font-bold tabular-nums text-white">
        {part}
      </strong>
    ) : (
      part
    ),
  );
}

const TOOL_META: Record<FixPlanTodo["tool"], { label: string; bg: string; text: string }> = {
  neo_mcp: { label: "Neo MCP", bg: "#22d3ee", text: "#ffffff" },
  creator_studio: { label: "Creator Studio", bg: "#c4a046", text: "#3f2e08" },
  google_doc: { label: "Google Doc", bg: "#84bd00", text: "#ffffff" },
};

function receiptHref(raw: string, siteUrl?: string | null): string | null {
  return resolveAbsoluteUrl(raw, siteUrl ?? undefined);
}

function markdownBoldLink(label: string, href: string): string {
  return `**[${label}](${href})**`;
}

function linkifyReceiptText(text: string, siteUrl?: string | null): string {
  const source = text.trim();
  if (!source) return source;
  const tokens = source.split(/(\s+)/);
  return tokens
    .map((token) => {
      if (!token || /^\s+$/.test(token)) return token;
      const trimmed = token.replace(/^[("'`]+|[)"'`,.;:]+$/g, "");
      const prefix = token.slice(0, token.indexOf(trimmed));
      const suffix = token.slice(prefix.length + trimmed.length);
      const href =
        /^https?:\/\//i.test(trimmed)
          ? trimmed
          : trimmed.startsWith("/")
            ? receiptHref(trimmed, siteUrl)
            : null;
      if (!href) return token;
      return `${prefix}${markdownBoldLink(href, href)}${suffix}`;
    })
    .join("");
}

function formatReceiptTargetPage(page: string, siteUrl?: string | null): string {
  const href = receiptHref(page, siteUrl);
  if (!href) return `- **${page.trim()}**`;
  return `- ${markdownBoldLink(href, href)}`;
}

export function formatDetailedPlanForTask(
  fix: PriorityFix,
  plan: DetailedFixPlan | null,
  receiptDocUrl?: string | null,
  siteUrl?: string | null,
): string {
  const receiptHrefUrl = receiptDocUrl ? receiptHref(receiptDocUrl, siteUrl) ?? receiptDocUrl.trim() : "";
  const receiptBlock = [
    "",
    "### Google Doc Receipt",
    "",
    receiptHrefUrl
      ? `- **Live Google Doc:** ${markdownBoldLink(receiptHrefUrl, receiptHrefUrl)}`
      : "- Create and verify a finished Google Doc receipt with before/after live proof and link it to this task.",
    "- Update this doc with before/after live snapshots and verification notes before marking the task complete.",
  ];
  if (!plan) {
    return [
      `### ${fix.title}`,
      "",
      `**Route:** **${TOOL_META[fix.route].label}**`,
      ...receiptBlock,
    ].join("\n");
  }
  return [
    "### Observations & Evidence",
    "",
    ...plan.reasoning.observations.map((obs) => `- ${linkifyReceiptText(obs, siteUrl)}`),
    "",
    "### Hypothesis",
    "",
    linkifyReceiptText(plan.reasoning.hypothesis, siteUrl),
    "",
    "### Success Metric",
    "",
    `**${linkifyReceiptText(plan.reasoning.successMetric, siteUrl)}**`,
    "",
    "### Overview",
    "",
    linkifyReceiptText(plan.overview, siteUrl),
    "",
    `**Route:** **${TOOL_META[plan.route ?? fix.route].label}**`,
    "",
    "**Target Pages:**",
    ...plan.targetPages.map((page) => formatReceiptTargetPage(page, siteUrl)),
    "",
    "### Execution Todos",
    "",
    ...plan.todos.map(
      (todo, i) =>
        `${i + 1}. **[${TOOL_META[todo.tool].label}] ${todo.title}** - ${linkifyReceiptText(todo.detail, siteUrl)}`,
    ),
    "",
    "### Verification",
    "",
    ...plan.verification.map((item) => `- **${linkifyReceiptText(item, siteUrl)}**`),
    "",
    "### Expected Impact",
    "",
    `**${linkifyReceiptText(plan.expectedImpact, siteUrl)}**`,
    ...receiptBlock,
  ].join("\n");
}

export function formatDetailedPlanReceiptHtml(
  fix: PriorityFix,
  plan: DetailedFixPlan | null,
  receiptDocUrl?: string | null,
  siteUrl?: string | null,
): string {
  const body = markdownToHtml(formatDetailedPlanForTask(fix, plan, receiptDocUrl, siteUrl));
  return `<!DOCTYPE html><html><body style="font-family:Lato,Arial,sans-serif;font-size:12pt;color:#111315;">${body}</body></html>`;
}

export function PriorityFixPlanModal({
  target,
  fingerprint,
  taskState,
  taskError,
  docUrl,
  pageEdits,
  savedPlan,
  readOnly = false,
  onClose,
  onSendToTasks,
}: {
  target: SelectedFixModalTarget | null;
  fingerprint: string;
  taskState: TaskState;
  taskError?: string | null;
  docUrl?: string | null;
  pageEdits?: NeoMcpPageEditRow[];
  savedPlan?: DetailedFixPlan | null;
  readOnly?: boolean;
  onClose: () => void;
  onSendToTasks: (
    taskKey: string,
    siteId: string,
    siteName: string,
    fix: PriorityFix,
    plan: DetailedFixPlan | null,
  ) => void;
}) {
  const [result, setResult] = useState<DetailedFixPlanResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [statusText, setStatusText] = useState("Building execution plan");
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const loadPlan = useCallback(
    async (nextTarget: SelectedFixModalTarget, forceRefresh = false) => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setLoading(true);
      setStatusText("Pulling GSC page & query evidence");
      setError(null);
      try {
        const res = await getOrGenerateDetailedFixPlan({
          fingerprint,
          card: nextTarget.card,
          fix: nextTarget.fix,
          forceRefresh,
          signal: ctrl.signal,
          onStatus: (next) => {
            if (!ctrl.signal.aborted) setStatusText(next);
          },
        });
        if (!ctrl.signal.aborted) {
          setResult(res);
        }
      } catch (err) {
        if (!ctrl.signal.aborted) {
          setError(err instanceof Error ? err.message : "Failed to generate detailed plan.");
        }
      } finally {
        if (!ctrl.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [fingerprint],
  );

  useEffect(() => {
    if (!target) {
      abortRef.current?.abort();
      setResult(null);
      setError(null);
      setLoading(false);
      return;
    }
    if (savedPlan) {
      abortRef.current?.abort();
      setResult({ plan: savedPlan, fromCache: true, generatedAt: "" });
      setError(null);
      setLoading(false);
      return;
    }
    if (readOnly) {
      abortRef.current?.abort();
      setLoading(false);
      setResult(null);
      setError("No saved plan is attached for this priority fix yet.");
      return;
    }
    setResult(null);
    void loadPlan(target, false);
    return () => {
      abortRef.current?.abort();
    };
  }, [loadPlan, readOnly, savedPlan, target]);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose, target]);

  const [drawerWidth, setDrawerWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem("neo-pulse-fix-plan-drawer-width:v1"));
      if (Number.isFinite(saved) && saved >= 420 && saved <= 1400) return saved;
    } catch {
      // ignore
    }
    return 680;
  });
  const [dragging, setDragging] = useState(false);

  const handleResizeStart = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startX = e.clientX;
      const startWidth = drawerWidth;
      setDragging(true);
      const onMove = (ev: PointerEvent) => {
        const maxWidth = Math.max(480, Math.floor(window.innerWidth * 0.92));
        const next = Math.min(maxWidth, Math.max(420, startWidth + (ev.clientX - startX)));
        setDrawerWidth(next);
      };
      const onUp = (ev: PointerEvent) => {
        const maxWidth = Math.max(480, Math.floor(window.innerWidth * 0.92));
        const next = Math.min(maxWidth, Math.max(420, startWidth + (ev.clientX - startX)));
        setDrawerWidth(next);
        setDragging(false);
        try {
          localStorage.setItem("neo-pulse-fix-plan-drawer-width:v1", String(next));
        } catch {
          // ignore
        }
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [drawerWidth],
  );

  const open = Boolean(target);
  const tone = target ? toneMeta(target.card.tone) : null;
  const activeRoute = result?.plan.route ?? target?.fix.route ?? "neo_mcp";
  const routeBadge = TOOL_META[activeRoute];

  const drawer = (
    <aside
      role="dialog"
      aria-modal="false"
      aria-label="Priority fix execution plan"
      aria-hidden={!open}
      style={{ width: `${drawerWidth}px` }}
      className={`fixed bottom-12 left-0 top-[var(--neo-pulse-manager-sticky-nav-height,4.25rem)] z-[80] flex max-w-[92vw] flex-col overflow-hidden border-r border-white/10 bg-[hsl(0_0%_6%)] text-white shadow-[8px_0_32px_rgba(0,0,0,0.55)] ${
        dragging ? "select-none transition-none" : "transition-[transform,opacity] duration-200 ease-out"
      } ${
        open
          ? "pointer-events-auto visible translate-x-0 opacity-100"
          : "pointer-events-none invisible -translate-x-full opacity-0"
      }`}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize plan drawer"
        onPointerDown={handleResizeStart}
        className="absolute inset-y-0 right-0 z-50 w-2 cursor-col-resize bg-transparent transition-colors hover:bg-primary/40 active:bg-primary/70"
      />
      {target && tone ? (
        <>
          <header className="shrink-0 space-y-2.5 border-b border-zinc-900 bg-black px-5 py-4 text-left">
        <div className="flex h-9 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 overflow-hidden">
            <span className="truncate text-base font-bold text-white">
              {target.card.name}
            </span>
            <span
              className="shrink-0 rounded-full px-2.5 py-0.5 text-base font-bold"
              style={{ background: tone.badge, color: tone.dot }}
            >
              {tone.label}
            </span>
            <span
              className="shrink-0 rounded-full px-2.5 py-0.5 text-base font-bold"
              style={{ background: routeBadge.bg, color: routeBadge.text }}
            >
              {routeBadge.label}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {docUrl ? (
              <a
                href={docUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Open Google Doc"
                title="Open Google Doc"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-zinc-900 shadow-none transition-colors hover:bg-zinc-800 hover:shadow-none focus:shadow-none"
              >
                <GoogleDocBrandIcon className="h-4 w-4" />
              </a>
            ) : null}
            {!readOnly ? (
              <>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void loadPlan(target, true)}
                  title="Refresh plan"
                  aria-label="Refresh plan"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-zinc-900 text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white disabled:opacity-50"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden />
                </button>
                <button
                  type="button"
                  disabled={loading || !result?.plan || taskState === "saving"}
                  aria-busy={taskState === "saving"}
                  onClick={() =>
                    onSendToTasks(
                      target.taskKey,
                      target.card.siteId,
                      target.card.name,
                      target.fix,
                      result?.plan ?? null,
                    )
                  }
                  className={`inline-flex h-8 w-[7.5rem] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md bg-white px-3 text-base font-semibold text-black shadow-none transition-[background-color,box-shadow,opacity] hover:bg-zinc-200 hover:shadow-none disabled:opacity-70 ${
                    taskState === "saving"
                      ? "animate-pulse shadow-[0_0_16px_rgba(255,255,255,0.75)] disabled:opacity-100"
                      : ""
                  }`}
                >
                  <Wand2 className="h-4 w-4 shrink-0" aria-hidden />
                  <span>{taskState === "saved" ? "Sent" : "Start"}</span>
                </button>
              </>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="Collapse plan pane"
              title="Collapse plan pane"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-zinc-900 text-zinc-300 transition-colors hover:bg-zinc-800 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>

        <h3 className="text-lg font-bold leading-snug text-white">
          {target.fix.title}
        </h3>
        {taskError ? <p className="truncate text-base text-red-400">{taskError}</p> : null}
      </header>

      <div className="relative min-h-0 flex-1 overflow-hidden">
              <ExecutionPlanSplashOverlay
                visible={loading || (!result && !error)}
                statusText={statusText}
                ariaLabel={statusText}
              />
              <div className="h-full space-y-4 overflow-y-auto px-6 py-5">
                {taskError ? (
                  <div
                    role="alert"
                    className="flex items-center gap-2.5 rounded-xl bg-black px-4 py-3 text-base text-zinc-200"
                    style={{ borderLeft: "4px solid #ef4444" }}
                  >
                    <AlertCircle className="h-5 w-5 shrink-0 text-[#ef4444]" aria-hidden />
                    <span>{taskError}</span>
                  </div>
                ) : null}
                {pageEdits && pageEdits.length > 0 ? (
                  <section
                    className="space-y-3 bg-zinc-900/60 px-4 py-3.5"
                    style={{ borderTop: "2px solid #84bd00" }}
                  >
                    <h4 className="text-base font-semibold uppercase tracking-wider text-[#84bd00]">
                      Changes Applied (Before / After)
                    </h4>
                    <div className="space-y-3">
                      {pageEdits.map((edit) => {
                        const rows: Array<{ field: string; before: string; after: string }> = [];
                        if (Array.isArray(edit.changes) && edit.changes.length > 0) {
                          for (const c of edit.changes) {
                            rows.push({
                              field: c.field,
                              before: c.before || "(empty)",
                              after: c.after || "(empty)",
                            });
                          }
                        } else if (edit.before && edit.after) {
                          if (edit.before.title !== edit.after.title) {
                            rows.push({
                              field: "Post Title",
                              before: edit.before.title || "(empty)",
                              after: edit.after.title || "(empty)",
                            });
                          }
                          if (edit.before.rankMathTitle !== edit.after.rankMathTitle) {
                            rows.push({
                              field: "SEO Title",
                              before: edit.before.rankMathTitle || "(empty)",
                              after: edit.after.rankMathTitle || "(empty)",
                            });
                          }
                          if (edit.before.rankMathDescription !== edit.after.rankMathDescription) {
                            rows.push({
                              field: "Meta Description",
                              before: edit.before.rankMathDescription || "(empty)",
                              after: edit.after.rankMathDescription || "(empty)",
                            });
                          }
                          if (edit.before.contentLength !== edit.after.contentLength) {
                            rows.push({
                              field: "Page Content",
                              before: `${edit.before.contentLength} chars`,
                              after: `${edit.after.contentLength} chars`,
                            });
                          }
                          if (
                            edit.before.schemaTypes.join(",") !== edit.after.schemaTypes.join(",")
                          ) {
                            rows.push({
                              field: "Schema",
                              before: edit.before.schemaTypes.join(", ") || "(none)",
                              after: edit.after.schemaTypes.join(", ") || "(none)",
                            });
                          }
                        }
                        return (
                          <div key={edit.url} className="space-y-2 bg-black/70 px-3.5 py-3">
                            <div className="flex items-center justify-between gap-2">
                              <a
                                href={edit.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="truncate text-base font-semibold text-[#22d3ee] hover:underline"
                              >
                                {edit.url}
                              </a>
                              <span
                                className={
                                  edit.ok
                                    ? "shrink-0 text-base font-semibold text-[#84bd00]"
                                    : "shrink-0 text-base font-semibold text-[#ef4444]"
                                }
                              >
                                {edit.ok ? "Verified" : "Failed"}
                              </span>
                            </div>
                            {edit.summary ? (
                              <p className="text-base text-zinc-300">{edit.summary}</p>
                            ) : null}
                            {edit.verifiedProof ? (
                              <p className="text-base text-zinc-400">
                                <span className="font-semibold text-[#84bd00]">Proof: </span>
                                {edit.verifiedProof}
                              </p>
                            ) : null}
                            {!edit.ok && edit.error ? (
                              <p className="text-base text-[#ef4444]">{edit.error}</p>
                            ) : null}
                            {rows.length > 0 ? (
                              <div className="overflow-x-auto">
                                <table className="w-full border-collapse text-left text-base">
                                  <thead>
                                    <tr className="border-b border-zinc-800 text-zinc-400">
                                      <th className="w-36 py-1.5 pr-3 font-semibold">Field</th>
                                      <th className="py-1.5 pr-3 font-semibold">Before</th>
                                      <th className="py-1.5 font-semibold">After</th>
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-zinc-800/70">
                                    {rows.map((r) => (
                                      <tr key={r.field} className="align-top">
                                        <td className="py-2 pr-3 font-semibold text-zinc-300">
                                          {r.field}
                                        </td>
                                        <td className="py-2 pr-3 text-zinc-400">{r.before}</td>
                                        <td className="py-2 text-white">{r.after}</td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ) : null}
                {error ? (
                  <div
                    className="flex items-center justify-between gap-4 rounded-xl bg-black px-4 py-3"
                    style={{ borderLeft: "4px solid #ef4444" }}
                  >
                    <div className="flex items-center gap-2.5 text-base text-zinc-200">
                      <AlertCircle className="h-5 w-5 shrink-0 text-[#ef4444]" aria-hidden />
                      <span>{error}</span>
                    </div>
                    <Button type="button" variant="tool" onClick={() => void loadPlan(target, true)}>
                      Retry
                    </Button>
                  </div>
                ) : result ? (
                  <>
                    <section
                      className="space-y-3 bg-zinc-900/60 px-4 py-3.5"
                      style={{ borderLeft: "2px solid #22d3ee" }}
                    >
                      <h4 className="text-base font-semibold uppercase tracking-wider text-[#22d3ee]">
                        Reasoning &amp; Hypothesis
                      </h4>
                      <div>
                        <p className="mb-1.5 text-base font-semibold text-white">
                          Observations &amp; Evidence
                        </p>
                        <ul className="divide-y divide-zinc-800/80 bg-black/60">
                          {result.plan.reasoning.observations.map((obs, i) => (
                            <li
                              key={`${i}`}
                              className="px-3.5 py-2.5 text-base leading-snug text-zinc-200"
                            >
                              {withBoldStats(obs)}
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="border-t border-zinc-800/80 pt-3">
                        <p className="mb-1 text-base font-semibold text-white">
                          Hypothesis
                        </p>
                        <p className="text-base leading-snug text-zinc-200">
                          {withBoldStats(result.plan.reasoning.hypothesis)}
                        </p>
                      </div>
                      <div className="border-t border-zinc-800/80 pt-3">
                        <p className="mb-1 text-base font-semibold text-white">
                          Success Metric
                        </p>
                        <p className="text-base font-semibold leading-snug text-[#84bd00]">
                          {result.plan.reasoning.successMetric}
                        </p>
                      </div>
                    </section>

                    <section className="rounded-xl bg-black px-4 py-3.5">
                      <h4 className="mb-1.5 text-base font-bold uppercase tracking-wider text-zinc-400">
                        Overview
                      </h4>
                      <p className="text-base leading-snug text-zinc-100">
                        {withBoldStats(result.plan.overview)}
                      </p>
                    </section>

                    <section className="space-y-2">
                      <h4 className="text-base font-bold uppercase tracking-wider text-zinc-400">
                        Target Pages
                      </h4>
                      <div className="flex flex-wrap gap-2">
                        {result.plan.targetPages.map((page) => (
                          <span
                            key={page}
                            className="rounded-full bg-black px-3 py-1 text-base font-medium text-zinc-200"
                          >
                            {page}
                          </span>
                        ))}
                      </div>
                    </section>

                    <section className="space-y-2">
                      <h4 className="text-base font-bold uppercase tracking-wider text-zinc-400">
                        Execution Todos
                      </h4>
                      <ol className="flex flex-col gap-2">
                        {result.plan.todos.map((todo, idx) => {
                          const tool = TOOL_META[todo.tool];
                          return (
                            <li
                              key={`${idx}-${todo.title}`}
                              className="flex flex-col gap-1.5 rounded-xl bg-black px-4 py-3"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex min-w-0 items-center gap-2.5">
                                  <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-base font-bold tabular-nums text-[#22d3ee]">
                                    {idx + 1}
                                  </span>
                                  <span className="text-base font-bold text-white">{todo.title}</span>
                                </div>
                                <span
                                  className="rounded-full px-2.5 py-0.5 text-base font-bold"
                                  style={{ background: tool.bg, color: tool.text }}
                                >
                                  {tool.label}
                                </span>
                              </div>
                              <p className="pl-8 text-base leading-snug text-zinc-300">
                                {todo.detail}
                              </p>
                            </li>
                          );
                        })}
                      </ol>
                    </section>

                    <section className="rounded-xl bg-black px-4 py-3.5">
                      <h4 className="mb-2 text-base font-bold uppercase tracking-wider text-zinc-400">
                        Verification
                      </h4>
                      <ul className="space-y-1.5 text-base text-zinc-200">
                        {result.plan.verification.map((item, idx) => (
                          <li key={`${idx}-${item}`} className="flex items-start gap-2">
                            <Check className="mt-1 h-4 w-4 shrink-0 text-[#84bd00]" aria-hidden />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </section>

                    <section
                      className="rounded-xl bg-black px-4 py-3.5"
                      style={{ borderLeft: "4px solid #84bd00" }}
                    >
                      <h4 className="mb-1 text-base font-bold uppercase tracking-wider text-[#84bd00]">
                        Expected Impact
                      </h4>
                      <p className="text-base text-zinc-100">{result.plan.expectedImpact}</p>
                    </section>
                  </>
                ) : null}
              </div>
          </div>
        </>
      ) : null}
    </aside>
  );

  return typeof document !== "undefined" ? createPortal(drawer, document.body) : drawer;
}
