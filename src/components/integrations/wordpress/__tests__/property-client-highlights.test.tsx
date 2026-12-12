import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PropertyClientHighlights } from "@/components/integrations/wordpress/PropertyClientLowerPanels";

const NOTES = {
  executiveSummary: "Blind Magic sessions held this month.",
  siteHighlights: [
    "Last 7 days, search clicks rose from 180 to 200.",
    "Monthly sessions stayed ahead of the prior month.",
    "AI visibility stayed at 42.5 percent.",
  ],
  workAndTasks: ["Rewrote titles on the commercial pages.", "Added FAQ blocks on the service pages."],
  nextMonthFocus: ["Refresh the homepage title.", "Expand the commercial blinds page."],
};

describe("PropertyClientHighlights", () => {
  it("shows a refresh icon instead of New tasks", () => {
    render(
      <PropertyClientHighlights
        meetingNotes={NOTES}
        recentChange="Last 7 days, search clicks rose from 180 to 200 (+11%)."
        onRefreshHighlights={() => {}}
      />,
    );

    const button = screen.getByRole("button", { name: "Refresh highlights" });
    expect(button).toHaveTextContent("");
    expect(button.querySelector(".lucide-refresh-cw")).not.toBeNull();
    expect(button.className).toContain("rounded-md");
    expect(screen.queryByText("New tasks")).toBeNull();
    expect(screen.queryByText("Shuffling")).toBeNull();
    expect(screen.queryByText("1")).toBeNull();
    expect(screen.getByRole("button", { name: "Pin Last 7 days, search clicks rose from 180 to 200 (+11%)." })).toBeTruthy();
  });

  it("pins a highlight circle so that line stays marked", async () => {
    const user = userEvent.setup();
    const onTogglePin = vi.fn();
    render(
      <PropertyClientHighlights
        meetingNotes={NOTES}
        recentChange="Last 7 days, search clicks rose from 180 to 200 (+11%)."
        pinnedLines={["AI visibility stayed at 42.5 percent."]}
        onTogglePin={onTogglePin}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Pin Monthly sessions stayed ahead of the prior month." }));
    expect(onTogglePin).toHaveBeenCalledWith("Monthly sessions stayed ahead of the prior month.");
    expect(
      screen.getByRole("button", { name: "Unpin AI visibility stayed at 42.5 percent." }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps the refresh icon and disables the button while highlights regenerate", async () => {
    const user = userEvent.setup();
    const onRefreshHighlights = vi.fn();
    const { rerender } = render(
      <PropertyClientHighlights
        meetingNotes={NOTES}
        recentChange="Last 7 days, search clicks rose from 180 to 200 (+11%)."
        onRefreshHighlights={onRefreshHighlights}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Refresh highlights" }));
    expect(onRefreshHighlights).toHaveBeenCalledTimes(1);

    rerender(
      <PropertyClientHighlights
        meetingNotes={NOTES}
        recentChange="Last 7 days, search clicks rose from 180 to 200 (+11%)."
        onRefreshHighlights={onRefreshHighlights}
        refreshingHighlights
      />,
    );

    const button = screen.getByRole("button", { name: "Refresh highlights" });
    expect(button).toHaveTextContent("");
    expect(button.querySelector(".lucide-refresh-cw")).not.toBeNull();
    expect(button).toBeDisabled();
    expect(button.className).toContain("animate-meta-opt-breathe");
  });

  it("shows unique short placeholders while highlights refresh, and keeps pinned lines", () => {
    render(
      <PropertyClientHighlights
        meetingNotes={NOTES}
        recentChange="Last 7 days, search clicks rose from 180 to 200 (+11%)."
        pinnedLines={["AI visibility stayed at 42.5 percent."]}
        onRefreshHighlights={() => {}}
        refreshingHighlights
      />,
    );

    expect(screen.queryByText("Monthly sessions stayed ahead of the prior month.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Pin Monthly sessions stayed ahead of the prior month." })).toBeNull();
    expect(screen.getByText("AI visibility stayed at 42.5 percent.")).toBeTruthy();
    const placeholders = screen.getAllByLabelText("Loading highlight");
    expect(placeholders.length).toBeGreaterThan(1);
    const delays = placeholders.map((node) => {
      const bar = node.querySelector(".highlight-load-sheen");
      expect(bar).not.toBeNull();
      expect(bar?.className).toContain("w-full");
      expect(bar?.className).toContain("h-2.5");
      expect(node.textContent?.trim()).toBe("");
      return (bar as HTMLElement).style.getPropertyValue("--sheen-delay");
    });
    expect(new Set(delays).size).toBe(delays.length);
  });
});
