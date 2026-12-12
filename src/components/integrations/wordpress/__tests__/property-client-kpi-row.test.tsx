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
  it("explains Search Clicks on hover", async () => {
    const user = userEvent.setup();
    renderKpiRow();
    await user.hover(screen.getByLabelText("Search clicks"));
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
      expect(tip).toHaveTextContent("Business Profile views on Search and Maps");
      expect(tip).toHaveTextContent("Last full month vs the month before");
      expect(tip.parentElement).toHaveClass(
        "z-[9999]",
        "rounded-md",
        "border-0",
        "bg-[#141416]",
        "text-white",
        "shadow-[0_0_8px_rgba(255,255,255,0.35),0_0_22px_rgba(255,255,255,0.28)]",
      );
      expect(tip).not.toHaveTextContent("1");
      expect(tip).not.toHaveTextContent("2");
      expect(tip.parentElement?.querySelector("[style]")).toHaveStyle({
        borderLeft: "2px solid #84bd00",
      });
    });
  });
});
