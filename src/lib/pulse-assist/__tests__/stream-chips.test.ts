import { describe, expect, it } from "vitest";
import { mergeStreamChipsIntoDone } from "../stream";

describe("mergeStreamChipsIntoDone", () => {
  it("copies live chips onto the done card when the card has no topics", () => {
    const merged = mergeStreamChipsIntoDone(
      {
        status: "done",
        card: { type: "answer", title: "Ask", body: "Hello" },
      },
      { status: "chips", relatedTopics: ["How do I add a task?"] },
    );
    expect(merged.relatedTopics).toEqual(["How do I add a task?"]);
    expect(merged.card?.relatedTopics).toEqual(["How do I add a task?"]);
  });

  it("keeps the done card topics when chips are empty", () => {
    const merged = mergeStreamChipsIntoDone(
      {
        status: "done",
        card: { type: "answer", relatedTopics: ["Existing"] },
      },
      null,
    );
    expect(merged.card?.relatedTopics).toEqual(["Existing"]);
  });
});
