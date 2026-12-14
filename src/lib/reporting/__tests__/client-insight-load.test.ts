import { beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  clientInsightLoadRequested,
  consumeClientInsightLoad,
  readClientInsightLoadVersion,
  requestClientInsightLoad,
  resetClientInsightLoadForTests,
  subscribeClientInsightLoad,
} from "@/lib/reporting/client-insight-load";

describe("client insight load", () => {
  beforeEach(() => {
    resetClientInsightLoadForTests();
  });

  it("stays idle until a left-panel site click requests the load", () => {
    expect(clientInsightLoadRequested("blind-magic")).toBe(false);
    expect(consumeClientInsightLoad("blind-magic")).toBe(false);
    expect(readClientInsightLoadVersion()).toBe(0);

    let notified = 0;
    const stop = subscribeClientInsightLoad(() => {
      notified += 1;
    });
    requestClientInsightLoad("blind-magic");
    expect(notified).toBe(1);
    expect(clientInsightLoadRequested("blind-magic")).toBe(true);
    expect(clientInsightLoadRequested("other")).toBe(false);
    expect(consumeClientInsightLoad("blind-magic")).toBe(true);
    expect(clientInsightLoadRequested("blind-magic")).toBe(false);
    stop();
  });

  it("requests the insight load from the left panel click, not from URL restore", () => {
    const feature = readFileSync(
      join(process.cwd(), "src/components/integrations/WordPressFeature.tsx"),
      "utf8",
    );
    const clickStart = feature.indexOf("const openProfileWithUrl");
    const clickEnd = feature.indexOf("useEffect(() => {", clickStart);
    const clickBlock = feature.slice(clickStart, clickEnd);
    expect(clickBlock).toContain("requestClientInsightLoad(siteId)");

    const urlStart = feature.indexOf("if (profileSiteId !== match.id) openProfile(match.id);");
    const urlBlock = feature.slice(urlStart, urlStart + 180);
    expect(urlBlock).toContain("openProfile(match.id)");
    expect(urlBlock).not.toContain("requestClientInsightLoad");

    const report = readFileSync(
      join(process.cwd(), "src/components/integrations/wordpress/PropertyClientReport.tsx"),
      "utf8",
    );
    expect(report).toContain("if (!consumeClientInsightLoad(siteId)) return;");
    expect(report).toContain("requestClientInsightLoad(siteId)");
  });
});
