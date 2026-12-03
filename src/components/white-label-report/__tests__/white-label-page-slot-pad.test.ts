import { describe, expect, it } from "vitest";
import { padWhiteLabelPageSlots } from "@/components/white-label-report/WhiteLabelPaginatedTableBar";

describe("padWhiteLabelPageSlots", () => {
  it("does not add trailing phantom rows when the page has data", () => {
    expect(padWhiteLabelPageSlots(["a", "b"], 10)).toEqual(["a", "b"]);
    expect(padWhiteLabelPageSlots(["a"], 2)).toEqual(["a"]);
  });

  it("reserves a short empty skeleton when there are no rows", () => {
    expect(padWhiteLabelPageSlots([], 10)).toEqual([null, null, null]);
    expect(padWhiteLabelPageSlots([], 2)).toEqual([null, null]);
    expect(padWhiteLabelPageSlots([], 1)).toEqual([null]);
  });
});
