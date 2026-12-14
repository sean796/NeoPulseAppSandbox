import { describe, expect, it } from "vitest";
import {
  legacyConnectedSiteTaskTitle,
  stripConnectedSiteTaskTitle,
} from "@/lib/tasks-connected-site-title";

describe("stripConnectedSiteTaskTitle", () => {
  it("keeps only the task when the connected site name leads the title", () => {
    expect(
      stripConnectedSiteTaskTitle("Blind Magic", "Blind Magic: Expand the blind repair page that drives calls"),
    ).toBe("Expand the blind repair page that drives calls");
  });

  it("leaves a title that already starts with the task", () => {
    expect(stripConnectedSiteTaskTitle("Blind Magic", "Rewrite the homepage title to lift CTR")).toBe(
      "Rewrite the homepage title to lift CTR",
    );
  });

  it("does not strip a different site name", () => {
    expect(stripConnectedSiteTaskTitle("Blind Magic", "Advance Blinds: Rewrite the ALTA page")).toBe(
      "Advance Blinds: Rewrite the ALTA page",
    );
  });
});

describe("legacyConnectedSiteTaskTitle", () => {
  it("rebuilds the old prefixed title for matching stored tasks", () => {
    expect(legacyConnectedSiteTaskTitle("Blind Magic", "Expand the blind repair page that drives calls")).toBe(
      "Blind Magic: Expand the blind repair page that drives calls",
    );
  });
});
