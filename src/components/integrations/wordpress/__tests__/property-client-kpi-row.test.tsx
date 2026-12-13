import { describe, expect, it } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TooltipProvider } from "@/ui";
import { PropertyClientKpiRow } from "@/components/integrations/wordpress/PropertyClientLowerPanels";
import { METRICS_FIXTURE } from "@/lib/task-summary-email/__tests__/task-summary-email-fixtures";

const blindMagic = METRICS_FIXTURE.clients[0]!;

function renderKpiRow() {
  return render(
    <TooltipProvider delayDuration={0}>
      <PropertyClientKpiRow summaryClient={blindMagic} />
    </TooltipProvider>,
  );
}

describe("PropertyClientKpiRow", () => {
  it("explains GSC Clicks on hover", async () => {
    const user = userEvent.setup();
    renderKpiRow();
    await user.hover(screen.getByLabelText("GSC clicks"));
    await waitFor(() => {
      expect(screen.getByRole("tooltip")).toHaveTextContent(
        "Search Console clicks",
      );
    });
  });

  it("explains Search Views on hover", async () => {
    const user = userEvent.setup();
    renderKpiRow();
    await user.hover(screen.getByLabelText("Search views"));
    await waitFor(() => {
      expect(screen.getByRole("tooltip")).toHaveTextContent(
        "Search Console impressions",
      );
    });
  });

  it("explains Phone Calls on hover", async () => {
    const user = userEvent.setup();
    renderKpiRow();
    await user.hover(screen.getByLabelText("Phone calls"));
    await waitFor(() => {
      expect(screen.getByRole("tooltip")).toHaveTextContent(
        "Business Profile phone calls",
      );
    });
  });

  it("explains Maps Views on hover", async () => {
    const user = userEvent.setup();
    renderKpiRow();
    await user.hover(screen.getByLabelText("Google Maps views"));
    await waitFor(() => {
      const tip = screen.getByRole("tooltip");
      const panel = tip.parentElement;
      expect(tip).toHaveTextContent("Business Profile views on Search and Maps");
      expect(tip).toHaveTextContent("Last full month vs the month before");
      expect(panel).toHaveClass(
        "z-[9999]",
        "rounded-md",
        "border",
        "border-white/15",
        "bg-[#141416]",
        "px-5",
        "py-3.5",
        "text-white",
        "shadow-[0_0_8px_rgba(255,255,255,0.35),0_0_22px_rgba(255,255,255,0.28)]",
      );
      expect(panel).not.toHaveClass("p-0");
      expect(panel).not.toHaveClass("bg-black/50");
      expect(tip).not.toHaveTextContent("1");
      expect(tip).not.toHaveTextContent("2");
      const list = panel?.querySelector("[style]");
      expect(list).toHaveClass("bg-black/50", "px-3.5", "py-2.5", "rounded");
      expect(list).toHaveStyle({
        borderLeft: "2px solid #84bd00",
      });
      expect(panel?.querySelector("li")).toHaveClass(
        "h-[var(--widget-row-height,2.75rem)]",
        "px-1",
      );
    });
  });
});
