import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { RecentTrendChip } from "@/components/white-label-report/RecentTrendChip";

describe("RecentTrendChip", () => {
  it("shows last month on the left and last week on the right in one pill", () => {
    const { container } = render(<RecentTrendChip tone="declining" trend="down" />);
    expect(screen.getByText("Declining")).toBeTruthy();
    expect(screen.getByText("Trending down")).toBeTruthy();
    const pill = container.firstElementChild as HTMLElement;
    expect(pill.className).toContain("w-[17.25rem]");
    expect(pill.getAttribute("aria-label")).toBe("Last month Declining. Recent trend Trending down");
    expect(pill.children[0]?.getAttribute("style")).toContain("rgb(127, 29, 29)");
    expect(pill.children[0]?.getAttribute("style")).toContain("rgb(255, 255, 255)");
    expect(pill.children[1]?.getAttribute("style")).toContain("rgb(127, 29, 29)");
    expect(pill.children[1]?.getAttribute("style")).toContain("rgb(255, 255, 255)");
  });

  it("keeps the reserved slot when last week is still missing", () => {
    const { container } = render(<RecentTrendChip tone="warming" trend={null} />);
    expect(screen.getByText("Warming phase")).toBeTruthy();
    expect(screen.queryByText("Holding")).toBeNull();
    const pill = container.firstElementChild as HTMLElement;
    expect(pill.className).toContain("w-[17.25rem]");
  });
});
