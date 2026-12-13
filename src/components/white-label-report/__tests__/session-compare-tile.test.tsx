import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TooltipProvider } from "@/ui";
import {
  AiVisibilitySentimentTile,
  SessionCompareTile,
} from "@/components/white-label-report/SessionCompareTile";

function renderWithTips(ui: ReactElement) {
  return render(<TooltipProvider delayDuration={0}>{ui}</TooltipProvider>);
}

describe("SessionCompareTile", () => {
  it("shows Now and Prev with a calendar icon on the month tile", () => {
    const { container } = renderWithTips(
      <SessionCompareTile
        heading="MOM - Clicks"
        period="month"
        ariaLabel="Month over month clicks, Nov vs Oct"
        nowLabel="Now"
        priorLabel="Prev"
        current={1357}
        prior={995}
        barColor="#84bd00"
        emptyLabel="No GA4 data"
      />,
    );

    expect(screen.getByLabelText("Month over month clicks, Nov vs Oct")).toBeInTheDocument();
    expect(screen.getByText("Now")).toBeInTheDocument();
    expect(screen.getByText("Prev")).toBeInTheDocument();
    expect(screen.queryByText("Nov")).toBeNull();
    expect(screen.queryByText("Oct")).toBeNull();
    expect(container.querySelector(".lucide-calendar")).not.toBeNull();
  });

  it("shows Now and Prev with a week icon on the week tile", () => {
    const { container } = renderWithTips(
      <SessionCompareTile
        heading="WOW - Clicks"
        period="week"
        ariaLabel="Week over week clicks, Dec 5 vs Nov 28"
        nowLabel="Now"
        priorLabel="Prev"
        current={284}
        prior={275}
        barColor="#84bd00"
        emptyLabel="No weekly clicks"
      />,
    );

    expect(screen.getByLabelText("Week over week clicks, Dec 5 vs Nov 28")).toBeInTheDocument();
    expect(screen.getByText("Now")).toBeInTheDocument();
    expect(screen.getByText("Prev")).toBeInTheDocument();
    expect(screen.queryByText("Dec 5")).toBeNull();
    expect(screen.queryByText("Nov 28")).toBeNull();
    expect(container.querySelector(".lucide-calendar-days")).not.toBeNull();
  });
});

describe("AiVisibilitySentimentTile", () => {
  it("uses the same row layout as Now and Prev, with short Vis and Sent labels", () => {
    const { container } = renderWithTips(
      <AiVisibilitySentimentTile visibilityPct={71.6} sentimentScore={72} />,
    );

    expect(screen.getByLabelText("AI visibility and sentiment")).toBeInTheDocument();
    expect(screen.getByText("AI")).toBeInTheDocument();
    expect(screen.getByText("Vis")).toBeInTheDocument();
    expect(screen.getByText("Sent")).toBeInTheDocument();
    expect(screen.getByText("71.6%")).toBeInTheDocument();
    expect(screen.getByText("72")).toBeInTheDocument();
    expect(screen.queryByText("AI visibility")).toBeNull();
    expect(screen.queryByText("AI sentiment")).toBeNull();
    expect(container.querySelector(".lucide-sparkles")).not.toBeNull();
  });

  it("explains the MOM box on hover", async () => {
    const user = userEvent.setup();
    renderWithTips(
      <SessionCompareTile
        heading="MOM - Clicks"
        period="month"
        ariaLabel="Month over month clicks"
        nowLabel="Now"
        priorLabel="Prev"
        current={1357}
        prior={995}
        barColor="#84bd00"
        emptyLabel="No GA4 data"
      />,
    );

    await user.hover(screen.getByLabelText("Month over month clicks"));
    await waitFor(() => {
      expect(screen.getByRole("tooltip")).toHaveTextContent(
        "Last full month of GA4 organic sessions",
      );
    });
  });

  it("explains the WOW box on hover", async () => {
    const user = userEvent.setup();
    renderWithTips(
      <SessionCompareTile
        heading="WOW - Clicks"
        period="week"
        ariaLabel="Week over week clicks"
        nowLabel="Now"
        priorLabel="Prev"
        current={284}
        prior={275}
        barColor="#84bd00"
        emptyLabel="No weekly clicks"
      />,
    );

    await user.hover(screen.getByLabelText("Week over week clicks"));
    await waitFor(() => {
      const tip = screen.getByRole("tooltip");
      const panel = tip.parentElement;
      expect(tip).toHaveTextContent("Latest 7 days of Search Console clicks");
      expect(panel).toHaveClass("bg-[#141416]", "px-5", "py-3.5", "rounded-md", "border", "border-white/15");
      expect(panel).not.toHaveClass("p-0");
      expect(panel).not.toHaveClass("bg-black/50");
      const list = panel?.querySelector("[style]");
      expect(list).toHaveClass("bg-black/50", "px-3.5", "py-2.5", "rounded");
      expect(list).toHaveStyle({ borderLeft: "2px solid #84bd00" });
      expect(panel?.querySelector("li")).toHaveClass(
        "h-[var(--widget-row-height,2.75rem)]",
        "px-1",
      );
    });
  });

  it("explains the AI box on hover", async () => {
    const user = userEvent.setup();
    renderWithTips(<AiVisibilitySentimentTile visibilityPct={71.6} sentimentScore={72} />);

    await user.hover(screen.getByLabelText("AI visibility and sentiment"));
    await waitFor(() => {
      expect(screen.getByRole("tooltip")).toHaveTextContent(
        "Vis: share of tracked prompts that mention this brand",
      );
    });
  });
});
