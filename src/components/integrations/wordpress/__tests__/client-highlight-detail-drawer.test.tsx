import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ClientHighlightDetailDrawer } from "@/components/integrations/wordpress/ClientHighlightDetailDrawer";
import type { TaskSummaryClientCard } from "@/lib/task-summary-email/task-summary-email-types";

const CARD: TaskSummaryClientCard = {
  id: "site-1",
  siteId: "site-1",
  siteUrl: "https://blindmagic.com",
  name: "Blind Magic",
  tone: "neutral",
  subtitle: "Monthly snapshot",
  metrics: {
    sessionsMonthly: 1200,
    sessionsMonthlyPrior: 1000,
    sessionsMonthlyPct: 20,
    sessions7d: 300,
    aiVisibilityPct: 42.5,
    aiVisibilityDelta: 3.2,
  },
  doneTasks: [],
  callout: "Sessions held.",
  enabled: true,
};

const EXPLANATION = {
  whatItMeans: "Sessions held this month.",
  whyItMatters: "Traffic stayed steady.",
  keyStats: ["GA4 sessions 1200"],
  keyDrivers: [{ title: "Homepage", tag: "GA4", detail: "Sessions stayed ahead." }],
  whatToWatch: [{ title: "CTR", tag: "GSC", detail: "Watch click rate." }],
  nextTask: {
    title: "Refresh the homepage title",
    detail: "Tighten the title around commercial blinds.",
    pages: ["/"],
  },
};

describe("ClientHighlightDetailDrawer Approve", () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(
      "neo-pulse-highlight-detail:v6:site-1:highlight:monthly sessions stayed ahead of the prior month.",
      JSON.stringify({
        generatedAt: "2026-12-13T12:00:00.000Z",
        explanation: EXPLANATION,
      }),
    );
  });

  it("keeps Approve, disables it, and breathes a white glow while the task saves", async () => {
    const user = userEvent.setup();
    let finish: ((ok: boolean) => void) | undefined;
    const onApproveTask = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          finish = resolve;
        }),
    );

    render(
      <ClientHighlightDetailDrawer
        target={{
          card: CARD,
          text: "Monthly sessions stayed ahead of the prior month.",
          kind: "highlight",
        }}
        existingTaskTitles={[]}
        onApproveTask={onApproveTask}
        onClose={() => {}}
      />,
    );

    const button = await screen.findByRole("button", { name: "Approve" });
    expect(button).toHaveTextContent("Approve");
    expect(button).not.toBeDisabled();

    await user.click(button);

    expect(onApproveTask).toHaveBeenCalledTimes(1);
    expect(button).toHaveTextContent("Approve");
    expect(button).toBeDisabled();
    expect(button.className).toContain("animate-approve-white-breathe");
    expect(button.className).not.toContain("animate-meta-opt-breathe");

    finish?.(true);
    await waitFor(() => {
      expect(button).not.toBeDisabled();
    });
    expect(button.className).not.toContain("animate-approve-white-breathe");
  });
});
