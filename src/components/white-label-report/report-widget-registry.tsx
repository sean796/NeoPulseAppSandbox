import type { ReactNode } from "react";
import { WhiteLabelAiVisibilitySection } from "@/components/white-label-report/WhiteLabelAiVisibilitySection";
import { WhiteLabelCitationsAndPromptsSection } from "@/components/white-label-report/WhiteLabelCitationsAndPromptsSection";
import { WhiteLabelLeadsAndGscSection } from "@/components/white-label-report/WhiteLabelLeadsAndGscSection";
import { WhiteLabelLocalGridSection } from "@/components/white-label-report/WhiteLabelLocalGridSection";
import { WhiteLabelPpcSection } from "@/components/white-label-report/WhiteLabelPpcSection";
import { WhiteLabelSpendSection } from "@/components/white-label-report/WhiteLabelSpendSection";
import { WhiteLabelTaskGoalsSection } from "@/components/white-label-report/WhiteLabelTaskGoalsSection";
import { WhiteLabelTasksSection } from "@/components/white-label-report/WhiteLabelTasksSection";
import type { WhiteLabelClientReport } from "@/lib/white-label-report/white-label-report-types";
import type { SeoOutcomeEntry } from "@/lib/reporting/reporting-outcomes-api";
import type { SurfaceId, WidgetColumnNode } from "@/lib/design-surface/design-surface-widgets";
import type { WhiteLabelReportTab } from "@/components/white-label-report/WhiteLabelReportHeader";
import {
  shareAiCitationsHasData,
  shareAiPromptsHasData,
  shareAiVisibilityHasData,
  shareLocalGridHasData,
  sharePpcHasData,
} from "@/lib/white-label-report/white-label-share-blank";

export function reportingSurfaceIdForTab(tab: WhiteLabelReportTab): SurfaceId {
  switch (tab) {
    case "seo":
      return "reporting.seo";
    case "local-grid":
      return "reporting.local-grid";
    case "ppc":
      return "reporting.ppc";
    case "tasks":
    case "archive":
      return "reporting.tasks";
    case "spend":
      return "reporting.spend";
    default:
      return "reporting.ai";
  }
}

export function buildReportWidgetSlots(args: {
  clientReport: WhiteLabelClientReport;
  embedded: boolean;
  taskGoals: SeoOutcomeEntry[];
  taskGoalsError: string | null;
}): Record<string, (node?: WidgetColumnNode) => ReactNode> {
  const { clientReport, embedded, taskGoals, taskGoalsError } = args;
  const hideBlank = !embedded;
  return {
    "ai.visibility_panel": (node) =>
      clientReport.promptwatch && (!hideBlank || shareAiVisibilityHasData(clientReport.promptwatch)) ? (
        <WhiteLabelAiVisibilitySection promptwatch={clientReport.promptwatch} style={node?.style} />
      ) : null,
    "ai.sentiment_panel": () => null,
    "ai.cited_urls_table": () =>
      clientReport.promptwatch &&
      (!hideBlank ||
        shareAiCitationsHasData(clientReport.promptwatch) ||
        shareAiPromptsHasData(clientReport.promptwatch)) ? (
        <WhiteLabelCitationsAndPromptsSection
          citedUrls={clientReport.promptwatch.citedUrls ?? []}
          trackedPrompts={clientReport.promptwatch.trackedPrompts ?? []}
          promptwatchSkipped={Boolean(clientReport.promptwatch.skipped)}
          promptwatchError={clientReport.promptwatch.error}
          hideBlankSections={hideBlank}
        />
      ) : null,
    "ai.tracked_prompts_table": () => null,
    "seo.leads_section": () =>
      clientReport.ndusLeads && clientReport.ga4 && clientReport.gsc ? (
        <WhiteLabelLeadsAndGscSection
          ndusLeads={clientReport.ndusLeads}
          ga4={clientReport.ga4}
          gsc={clientReport.gsc}
          gbp={clientReport.gbp}
          period={clientReport.period}
          hideBlankSections={hideBlank}
        />
      ) : null,
    "seo.ga4_section": () => null,
    "seo.gsc_section": () => null,
    "seo.gbp_section": () => null,
    "local_grid.panel": () =>
      !hideBlank || shareLocalGridHasData(clientReport.localGrid) ? (
        <WhiteLabelLocalGridSection localGrid={clientReport.localGrid} />
      ) : null,
    "ppc.panel": () =>
      !hideBlank || sharePpcHasData(clientReport.ppc) ? (
      <WhiteLabelPpcSection
        ppc={clientReport.ppc}
        period={clientReport.period}
        comparePeriod={clientReport.calendar?.comparePeriod}
      />
    ) : null,
    "tasks_report.goals": () =>
      embedded ? (
        <WhiteLabelTaskGoalsSection
          entries={taskGoals}
          topPages={clientReport.gsc?.topPages ?? []}
          error={taskGoalsError}
        />
      ) : null,
    "tasks_report.completed_list": () => <WhiteLabelTasksSection tasks={clientReport.tasks ?? []} />,
    "spend.panel": () => <WhiteLabelSpendSection spend={clientReport.spend} />,
  };
}
