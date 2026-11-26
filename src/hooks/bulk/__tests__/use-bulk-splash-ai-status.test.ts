import { describe, expect, it } from "vitest";
import {
  defaultSplashStatusForStep,
  FACT_CHECKER_SPLASH_STATUS,
  FACT_CHECKING_SPLASH_STATUS,
  NAP_AUDIT_SPLASH_STATUS,
  isFactCheckerSplashStep,
  isFactCheckingSplashStep,
  isNapAuditSplashStep,
} from "../use-bulk-splash-ai-status";

describe("defaultSplashStatusForStep", () => {
  it("maps Blog Ideas steps to curating blog post ideas", () => {
    expect(defaultSplashStatusForStep("Generating blog ideas").status).toBe(
      "Curating blog post ideas",
    );
    expect(defaultSplashStatusForStep("Generating blog ideas").visual).toBe("ideas");
  });

  it("keeps the Fact checking label and factcheck graphic exact", () => {
    expect(isFactCheckingSplashStep("Fact checking")).toBe(true);
    expect(defaultSplashStatusForStep("Fact checking")).toEqual(FACT_CHECKING_SPLASH_STATUS);
    expect(defaultSplashStatusForStep("Fact checking").status).toBe("Fact checking");
    expect(defaultSplashStatusForStep("Fact checking").visual).toBe("factcheck");
  });

  it("keeps the Fact checker label and factchecker graphic exact", () => {
    expect(isFactCheckerSplashStep("Facts, originality, and authority checker")).toBe(true);
    expect(defaultSplashStatusForStep("Facts, originality, and authority checker")).toEqual(
      FACT_CHECKER_SPLASH_STATUS,
    );
    expect(defaultSplashStatusForStep("Facts, originality, and authority checker").status).toBe(
      "Facts, originality, and authority checker",
    );
    expect(defaultSplashStatusForStep("Facts, originality, and authority checker").visual).toBe(
      "factchecker",
    );
  });

  it("maps Reviewing content to the same Fact checker graphic", () => {
    const step = "Facts, originality, and authority checker: Reviewing content";
    expect(isFactCheckerSplashStep(step)).toBe(true);
    expect(defaultSplashStatusForStep(step)).toEqual({
      status: "Reviewing content",
      visual: "factchecker",
    });
  });

  it("keeps the NAP audit label and napaudit graphic exact", () => {
    expect(isNapAuditSplashStep("NAP audit")).toBe(true);
    expect(defaultSplashStatusForStep("NAP audit")).toEqual(NAP_AUDIT_SPLASH_STATUS);
    expect(defaultSplashStatusForStep("NAP audit").status).toBe("NAP audit");
    expect(defaultSplashStatusForStep("NAP audit").visual).toBe("napaudit");
  });

  it("maps Reviewing HTML to the publish splash", () => {
    expect(defaultSplashStatusForStep("Reviewing HTML")).toEqual({
      status: "Reviewing HTML",
      visual: "publish",
    });
  });

  it("does not treat content checklist or CSV steps as blog idea curation", () => {
    expect(defaultSplashStatusForStep("Generating checklist...").visual).toBe("writing");
    expect(defaultSplashStatusForStep("Generating checklist...").status).not.toMatch(
      /blog post ideas/i,
    );
    expect(defaultSplashStatusForStep("Reading CSV").visual).toBe("writing");
    expect(defaultSplashStatusForStep("Building blueprint").visual).toBe("writing");
  });
});
