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
        onRefreshHighlights={() => {}}
      />,
    );

    const button = screen.getByRole("button", { name: "Refresh highlights" });
    expect(button).toHaveTextContent("");
    expect(button.querySelector(".lucide-refresh-cw")).not.toBeNull();
    expect(button.className).toContain("rounded-md");
    expect(button.className).toContain("h-7");
    expect(button.className).toContain("w-7");
    expect(button.className).toContain("bg-[#84bd00]/15");
    expect(button.className).toContain("text-[#84bd00]");
    expect(button.className).not.toContain("rounded-full");
    expect(button.className).not.toContain("highlight-candy-btn");
    expect(button.className).not.toContain("bg-[#22d3ee]");
    expect(screen.queryByText("New tasks")).toBeNull();
    expect(screen.queryByText("Shuffling")).toBeNull();
    expect(screen.getByRole("navigation", { name: "Highlights pages" }).className).toContain("justify-start");
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Pin Last 7 days, search clicks rose from 180 to 200." })).toBeTruthy();
  });

  it("shows Category focus in the highlights header", async () => {
    const user = userEvent.setup();
    const onCategoryFocusChange = vi.fn();
    render(
      <PropertyClientHighlights
        meetingNotes={NOTES}
        categoryFocus={["all"]}
        onCategoryFocusChange={onCategoryFocusChange}
        onRefreshHighlights={() => {}}
      />,
    );

    const header = screen.getByLabelText("Client highlights and focus").querySelector(".h-10");
    expect(header).not.toBeNull();
    const picker = screen.getByRole("button", { name: "Category focus" });
    expect(picker).toHaveTextContent("All");
    expect(picker.className).toContain("min-w-[12.5rem]");
    expect(picker.className).toContain("w-max");
    expect(picker.querySelector("span")?.className).not.toContain("truncate");
    expect(picker.querySelector("svg")).not.toBeNull();
    expect(picker.querySelector("span")?.className).toContain("text-center");
    expect(picker.querySelector("span")?.className).toContain("whitespace-nowrap");
    expect(picker.querySelector(".highlight-category-label")?.textContent).toBe("All");
    expect(picker.className).toContain("rounded-full");
    expect(picker.className).toContain("highlight-candy-btn");
    expect(picker.className).toContain("bg-[#84bd00]/15");
    expect(picker.className).toContain("text-[#84bd00]");
    expect(picker.className).not.toContain("bg-[#22d3ee]");
    expect(picker.className).toContain("hover:bg-[#84bd00]/25");
    expect(picker.className).toContain("hover:text-[#84bd00]");
    expect(picker.className).not.toContain("hover:bg-white");
    expect(picker.className).not.toContain("hover:text-black");
    expect(picker.className).toContain("h-8");
    expect(header?.contains(picker)).toBe(true);
    expect(header?.contains(screen.getByRole("button", { name: "Refresh highlights" }))).toBe(true);
    const title = screen.getByText("Client Highlights & Focus");
    const refresh = screen.getByRole("button", { name: "Refresh highlights" });
    expect(title.parentElement?.contains(picker)).toBe(true);
    expect(title.parentElement?.contains(refresh)).toBe(true);
    expect(title.className).toContain("rounded-full");
    expect(title.className).toContain("h-8");
    expect(title.className).toContain("w-[calc(28ch+2.5rem)]");
    expect(title.className).toContain("bg-[#84bd00]/15");
    expect(
      Boolean(refresh.compareDocumentPosition(picker) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(header?.textContent).not.toContain("5");

    await user.click(picker);
    expect(screen.queryByRole("menuitemcheckbox")).toBeNull();
    const all = screen.getByRole("menuitem", { name: "All" });
    const gsc = screen.getByRole("menuitem", { name: "GSC" });
    expect(all.closest("[role='menu']")?.className).toContain("min-w-[12.5rem]");
    expect(all.closest("[role='menu']")?.className).toContain("overflow-y-auto");
    expect(screen.getByRole("menuitem", { name: "Multimedia" })).toBeTruthy();
    expect(screen.getByRole("menuitem", { name: "Schema" })).toBeTruthy();
    expect(all.className).toContain("bg-transparent");
    expect(gsc.className).toContain("bg-white/[0.03]");
    expect(gsc.className).toContain("focus:bg-ui-field-hover");
    expect(gsc.className).toContain("data-[highlighted]:bg-ui-field-hover");
    expect(gsc.className).not.toContain("focus:bg-white");
    expect(gsc.className).not.toContain("focus:text-black");
    expect(gsc.className).not.toContain("focus:bg-accent");
    expect(gsc.querySelector("svg")).toBeNull();
    await user.click(gsc);
    expect(onCategoryFocusChange).toHaveBeenCalledWith(["gsc"]);
  });

  it("shows one category and a count for the rest", () => {
    render(
      <PropertyClientHighlights
        meetingNotes={NOTES}
        categoryFocus={["impressions", "mapsViews"]}
      />,
    );

    const picker = screen.getByRole("button", { name: "Category focus" });
    expect(picker).toHaveTextContent("Impressions +1");
    expect(picker).not.toHaveTextContent("Maps views");
  });

  it("shows model highlight and focus lines as written", () => {
    render(<PropertyClientHighlights meetingNotes={NOTES} />);

    expect(screen.getByText("Last 7 days, search clicks rose from 180 to 200.")).toBeTruthy();
    expect(screen.getByText("Monthly sessions stayed ahead of the prior month.")).toBeTruthy();
    expect(screen.getByText("Refresh the homepage title.")).toBeTruthy();
    expect(screen.queryByText("Last 7 days, search clicks rose from 180 to 200 (+11%).")).toBeNull();
  });

  it("does not inject All-category pins into a Schema view", () => {
    render(
      <PropertyClientHighlights
        meetingNotes={{
          ...NOTES,
          siteHighlights: [
            "37 schema pages drove 1,020 GSC clicks.",
            "/duette led with 202 GSC clicks and 244 GA4 views.",
            "FAQPage markup is live on 12 listed pages.",
          ],
          nextMonthFocus: ["Add FAQ answers on the Duette page.", "Refresh Product schema on shutter pages."],
        }}
        categoryFocus={["schema"]}
        pinnedLines={["Last 7 days, search clicks rose from 180 to 200.", "AI visibility stayed at 42.5 percent."]}
      />,
    );

    expect(screen.getByText("37 schema pages drove 1,020 GSC clicks.")).toBeTruthy();
    expect(screen.queryByText("Last 7 days, search clicks rose from 180 to 200.")).toBeNull();
    expect(screen.queryByText("AI visibility stayed at 42.5 percent.")).toBeNull();
  });

  it("pins a highlight circle so that line stays marked", async () => {
    const user = userEvent.setup();
    const onTogglePin = vi.fn();
    render(
      <PropertyClientHighlights
        meetingNotes={NOTES}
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
        onRefreshHighlights={onRefreshHighlights}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Refresh highlights" }));
    expect(onRefreshHighlights).toHaveBeenCalledTimes(1);

    rerender(
      <PropertyClientHighlights
        meetingNotes={NOTES}
        onRefreshHighlights={onRefreshHighlights}
        refreshingHighlights
      />,
    );

    const button = screen.getByRole("button", { name: "Refresh highlights" });
    expect(button).toHaveTextContent("");
    expect(button.querySelector(".lucide-refresh-cw")).not.toBeNull();
    expect(button).toBeDisabled();
    expect(button.className).toContain("highlight-refresh-breathe");
    expect(button.className).not.toContain("animate-meta-opt-breathe");
    expect(button.className).toContain("border-0");
  });

  it("shows loading rows instead of the empty Reporting prompt while highlights load", () => {
    render(
      <PropertyClientHighlights
        meetingNotes={null}
        onRefreshHighlights={() => {}}
        refreshingHighlights
      />,
    );

    expect(screen.queryByText("Open Reporting once to populate client highlights.")).toBeNull();
    expect(screen.getAllByLabelText("Loading highlight")).toHaveLength(5);
  });

  it("shows Priority Fix / task fallbacks when Reporting highlights are missing", () => {
    render(
      <PropertyClientHighlights
        meetingNotes={null}
        fallbackTaskLines={[
          "Optimize titles on Cellular & Roller Shade pages to lift 84 clicks",
          "Add internal links from Homepage to core shade pages for position",
        ]}
      />,
    );

    expect(screen.queryByText("Open Reporting once to populate client highlights.")).toBeNull();
    expect(
      screen.getByText("Optimize titles on Cellular & Roller Shade pages to lift 84 clicks"),
    ).toBeTruthy();
    expect(
      screen.getByText("Add internal links from Homepage to core shade pages for position"),
    ).toBeTruthy();
  });

  it("never shows the blank Reporting prompt when notes and fallbacks are empty", () => {
    render(<PropertyClientHighlights meetingNotes={null} />);
    expect(screen.queryByText("Open Reporting once to populate client highlights.")).toBeNull();
  });

  it("shows the same sheen placeholders when a category switch is loading", () => {
    render(
      <PropertyClientHighlights
        meetingNotes={NOTES}
        categoryFocus={["ai"]}
        onRefreshHighlights={() => {}}
        refreshingHighlights
      />,
    );

    expect(screen.getByRole("button", { name: "Category focus" })).toHaveTextContent("AI");
    expect(screen.queryByText("Monthly sessions stayed ahead of the prior month.")).toBeNull();
    expect(screen.getAllByLabelText("Loading highlight")).toHaveLength(5);
    expect(document.querySelectorAll(".highlight-load-sheen")).toHaveLength(5);
  });

  it("fills every highlight row with a placeholder while refresh runs, even with one pinned line", () => {
    render(
      <PropertyClientHighlights
        meetingNotes={{
          ...NOTES,
          siteHighlights: ["AI visibility stayed at 42.5 percent."],
          nextMonthFocus: [],
        }}
        pinnedLines={["AI visibility stayed at 42.5 percent."]}
        onRefreshHighlights={() => {}}
        refreshingHighlights
      />,
    );

    expect(screen.queryByText("AI visibility stayed at 42.5 percent.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Unpin AI visibility stayed at 42.5 percent." })).toBeNull();
    const placeholders = screen.getAllByLabelText("Loading highlight");
    expect(placeholders).toHaveLength(5);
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

  it("pages highlight rows from the bottom bar", async () => {
    const user = userEvent.setup();
    render(
      <PropertyClientHighlights
        meetingNotes={{
          ...NOTES,
          siteHighlights: [
            "Highlight one",
            "Highlight two",
            "Highlight three",
            "Highlight four",
          ],
        }}
      />,
    );

    const list = screen.getByLabelText("Client highlights and focus").querySelector("ol");
    expect(list?.className).toContain("overflow-hidden");
    expect(list?.className).toContain("client-widget-list");
    expect(list?.className).not.toContain("overflow-y-scroll");
    expect(list?.className).not.toContain("overflow-y-auto");
    expect(screen.getByText("Highlight one")).toBeTruthy();
    expect(screen.queryByText("Expand the commercial blinds page.")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Expand the commercial blinds page.")).toBeTruthy();
    expect(screen.queryByText("Highlight one")).toBeNull();
    expect(screen.getByRole("button", { name: "Page" })).toHaveTextContent("2");
    expect(screen.getByRole("button", { name: "Page" })).not.toHaveTextContent("Page");
  });
});
