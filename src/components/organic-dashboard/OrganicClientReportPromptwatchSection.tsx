import { OrganicClientReportAccordion } from "@/components/organic-dashboard/OrganicClientReportAccordion";
import type {
  OrganicPromptwatchPromptRow,
  OrganicPromptwatchSummary,
} from "@/lib/organic-dashboard/organic-dashboard-promptwatch";

export type OrganicClientReportPromptwatchSectionProps = {
  summary: OrganicPromptwatchSummary;
  pdfExport?: boolean;
};

function PromptAccordionCard({
  id,
  title,
  prompts,
  pdfExport,
}: {
  id: string;
  title: string;
  prompts: OrganicPromptwatchPromptRow[];
  pdfExport: boolean;
}) {
  if (prompts.length === 0) return null;

  const list = (
    <ul className="m-0 flex list-none flex-col divide-y divide-[#e4e4e7] p-0">
      {prompts.map((row) => (
        <li
          key={row.prompt}
          className="grid min-h-[3rem] grid-cols-[minmax(0,1fr)_3.5rem] items-center gap-6 py-2 text-sm leading-snug text-[#18181b]"
        >
          <span className="max-w-[54ch] line-clamp-2 break-words">{row.prompt}</span>
          <span className="text-right tabular-nums font-semibold text-[#09090b]">
            {row.visibilityLabel}
          </span>
        </li>
      ))}
    </ul>
  );

  if (pdfExport) {
    return (
      <div className="organic-client-report-export__opportunity">
        <h3 className="m-0 py-0.5 text-base font-bold leading-snug text-[#09090b]">
          {title}
        </h3>
        <div className="pt-1.5">{list}</div>
      </div>
    );
  }

  return (
    <div className="organic-client-report-export__opportunity">
      <OrganicClientReportAccordion
        id={id}
        variant="card"
        title={title}
        contentClassName="pt-1.5 pb-1"
      >
        {list}
      </OrganicClientReportAccordion>
    </div>
  );
}

export function OrganicClientReportPromptwatchSection({
  summary,
  pdfExport = false,
}: OrganicClientReportPromptwatchSectionProps) {
  const brandedPrompts = summary.brandedPrompts ?? [];
  const nonBrandedPrompts = summary.nonBrandedPrompts ?? [];
  const hasSplitPrompts = brandedPrompts.length > 0 || nonBrandedPrompts.length > 0;

  if (summary.scorecardRows.length === 0 && !hasSplitPrompts && summary.topPrompts.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-3">
      {summary.scorecardRows.length > 0 ? (
        <div className="organic-client-report-export__metric-stack">
          <div className="overflow-x-auto">
            <table className="organic-client-report-export__metric-table">
              <thead>
                <tr>
                  <th scope="col">AI Visibility Metric</th>
                  <th scope="col">Result</th>
                </tr>
              </thead>
              <tbody>
                {summary.scorecardRows.map((row) => (
                  <tr key={row.label}>
                    <td>{row.label}</td>
                    <td className="tabular-nums font-semibold">{row.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {hasSplitPrompts ? (
        <div className="flex flex-col gap-2.5">
          <PromptAccordionCard
            id="promptwatch-branded-prompts"
            title={`Branded Buyer Questions (${brandedPrompts.length})`}
            prompts={brandedPrompts}
            pdfExport={pdfExport}
          />
          <PromptAccordionCard
            id="promptwatch-non-branded-prompts"
            title={`Non-Branded Buyer Questions (${nonBrandedPrompts.length})`}
            prompts={nonBrandedPrompts}
            pdfExport={pdfExport}
          />
        </div>
      ) : (
        <PromptAccordionCard
          id="promptwatch-top-prompts"
          title={`Top Buyer Questions Recommending Your Business (${summary.topPrompts.length})`}
          prompts={summary.topPrompts}
          pdfExport={pdfExport}
        />
      )}
    </div>
  );
}
