import { describe, expect, it } from "vitest";
import {
  baselineClientCards,
  buildClientMetrics,
  metricsPacketForPrompt,
  percentChange,
  recentWeekSessionHighlight,
  toneFromMonthlyGa4,
} from "@/lib/task-summary-email/task-summary-email-metrics";
import type { SummaryWindow } from "@/lib/task-summary-email/task-summary-email-metrics";
import {
  comparisonBarWidths,
  gaugeWidthPct,
  portfolioToneCounts,
} from "@/lib/task-summary-email/task-summary-email-card-html";
import { METRICS_FIXTURE } from "./task-summary-email-fixtures";

function monthlySessions(current: number, prior: number | null): SummaryWindow {
  return {
    startDate: "2026-11-01",
    endDate: "2026-11-30",
    priorStartDate: "2026-10-01",
    priorEndDate: "2026-10-31",
    gsc: null,
    ga4:
      prior === null
        ? { current: { sessions: current, keyEvents: 0 }, prior: null }
        : {
            current: { sessions: current, keyEvents: 0 },
            prior: { sessions: prior, keyEvents: 0 },
          },
    gbp: null,
    ai: null,
    leads: null,
  };
}

const [blindMagic, blindSpot] = METRICS_FIXTURE.clients;

describe("task-summary-email-metrics", () => {
  it("formats signed percent changes and skips missing or zero priors", () => {
    expect(percentChange(118, 100)).toBe("+18%");
    expect(percentChange(480, 500)).toBe("-4%");
    expect(percentChange(5, 5)).toBe("0%");
    expect(percentChange(9, null)).toBeNull();
    expect(percentChange(9, 0)).toBeNull();
  });

  it("extracts numeric full-month GA4 sessions and AI visibility metrics for graphical cards", () => {
    const m = buildClientMetrics(blindMagic!.weekly, blindMagic!.monthly);
    expect(m).toEqual({
      sessionsMonthly: 1050,
      sessionsMonthlyPrior: 1000,
      sessionsMonthlyPct: 5,
      sessions7d: 480,
      sessions7dPrior: 500,
      sessions7dPct: -4,
      weekLabel: "Nov 30",
      priorWeekLabel: "Nov 23",
      monthLabel: "Nov",
      priorMonthLabel: "Oct",
      comparison: undefined,
      addedDate: null,
      warmingPhase: false,
      seasonLabel: null,
      aiVisibilityPct: 34,
      aiVisibilityDelta: -3,
    });
    const yoyMonthly: SummaryWindow = {
      ...blindMagic!.monthly,
      priorStartDate: "2025-11-01",
      priorEndDate: "2025-11-30",
      comparison: "yoy",
    };
    const mYoy = buildClientMetrics(blindMagic!.weekly, yoyMonthly, {
      addedDate: "2026-11-10",
      warmingPhase: true,
      seasonLabel: "Off season",
    });
    expect(mYoy.monthLabel).toBe("Nov '26");
    expect(mYoy.priorMonthLabel).toBe("Nov '25");
    expect(mYoy.comparison).toBe("yoy");
    expect(mYoy.addedDate).toBe("2026-11-10");
    expect(mYoy.warmingPhase).toBe(true);
    expect(mYoy.seasonLabel).toBe("Off season");
    expect(buildClientMetrics(blindSpot!.weekly, blindSpot!.monthly)).toEqual({
      sessionsMonthly: null,
      sessionsMonthlyPrior: null,
      sessionsMonthlyPct: null,
      sessions7d: null,
      sessions7dPrior: null,
      sessions7dPct: null,
      weekLabel: "Nov 30",
      priorWeekLabel: "Nov 23",
      monthLabel: "Nov",
      priorMonthLabel: "Oct",
      comparison: undefined,
      addedDate: null,
      warmingPhase: false,
      seasonLabel: null,
      aiVisibilityPct: null,
      aiVisibilityDelta: null,
    });
  });

  it("applies warming phase for new clients, 15% neutral margin, and defaults missing prior to neutral", () => {
    expect(toneFromMonthlyGa4(monthlySessions(50, 100), true)).toBe("warming");
    expect(toneFromMonthlyGa4(monthlySessions(200, 100), true)).toBe("warming");
    expect(toneFromMonthlyGa4(monthlySessions(115, 100))).toBe("neutral");
    expect(toneFromMonthlyGa4(monthlySessions(85, 100))).toBe("neutral");
    expect(toneFromMonthlyGa4(monthlySessions(116, 100))).toBe("improving");
    expect(toneFromMonthlyGa4(monthlySessions(84, 100))).toBe("declining");
    expect(toneFromMonthlyGa4(monthlySessions(100, null))).toBe("neutral");
  });

  it("sets baseline tone from monthly GA4 organic sessions and counts warming phase separately", () => {
    const cards = baselineClientCards(METRICS_FIXTURE);
    expect(cards.map((card) => card.siteId)).toEqual(["site-bm", "site-bs"]);
    expect(cards[0]?.tone).toBe("neutral");
    expect(cards[0]?.metrics.sessionsMonthly).toBe(1050);
    expect(cards[0]?.metrics.seasonLabel).toBe("Off season");
    expect(cards[0]?.doneTasks).toEqual([]);
    expect(cards[1]?.tone).toBe("neutral");
    expect(cards[1]?.metrics.sessionsMonthly).toBeNull();
    expect(portfolioToneCounts(cards)).toEqual({
      improving: 0,
      warming: 0,
      neutral: 2,
      declining: 0,
      total: 2,
    });
  });

  it("writes a last-7-days highlight from current and prior sessions", () => {
    expect(recentWeekSessionHighlight(38, 42)).toBe(
      "Last 7 days, sessions fell from 42 to 38 (-10%).",
    );
    expect(recentWeekSessionHighlight(52, 38)).toBe(
      "Last 7 days, sessions rose from 38 to 52 (+37%).",
    );
    expect(recentWeekSessionHighlight(42, 42)).toBe("Last 7 days, sessions held at 42.");
    expect(recentWeekSessionHighlight(38, null)).toBe(
      "Last 7 days: 38 organic sessions, with no prior week to compare.",
    );
    expect(recentWeekSessionHighlight(null, 42)).toBeNull();
  });

  it("scales comparison bars and AI gauges safely", () => {
    expect(comparisonBarWidths(276, 253)).toEqual({ nowPct: 100, priorPct: 92 });
    expect(comparisonBarWidths(5, 500)).toEqual({ nowPct: 6, priorPct: 100 });
    expect(gaugeWidthPct(40.4)).toBe(40);
    expect(gaugeWidthPct(0)).toBe(0);
  });

  it("passes explicit data status flags and portfolio totals to the prompt", () => {
    const packet = JSON.parse(metricsPacketForPrompt(METRICS_FIXTURE));
    expect(packet.clients).toHaveLength(2);
    expect(packet.clients[1].weekly.dataStatus).toEqual({
      gsc: false,
      ga4: false,
      gbp: false,
      aiVisibility: false,
      leads: false,
    });
    expect(packet.portfolio.weekly.clicks).toEqual({ current: 118, prior: 100 });
    expect(packet.portfolio.weekly.leads).toEqual({ current: 0, prior: 0 });
  });
});
