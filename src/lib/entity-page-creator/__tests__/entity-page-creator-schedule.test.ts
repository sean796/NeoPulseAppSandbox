import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/integrations/storage", () => ({
  getStoredSites: vi.fn(() => [
    {
      id: "kwb",
      name: "KWB",
      siteUrl: "https://kwbllp.com",
      entitySitemapUrl: "https://kwbllp.com/entity-sitemap.xml",
    },
  ]),
}));

import type { WordPressSite } from "@/components/integrations/types";
import { buildEntityPageCreatorWordPressPosting } from "@/lib/entity-page-creator/entity-page-creator-schedule";
import { resolveBulkWordPressPublishDate } from "@/lib/wordpress-scheduler";

const site: WordPressSite = {
  id: "kwb",
  name: "KWB",
  siteUrl: "https://kwbllp.com",
  username: "user",
  appPassword: "pass",
  connectedAt: 0,
  entitySitemapUrl: "https://kwbllp.com/entity-sitemap.xml",
};

describe("buildEntityPageCreatorWordPressPosting", () => {
  it("publishes immediately when scheduleFrequency is immediately", () => {
    const posting = buildEntityPageCreatorWordPressPosting(site, 3, {
      locationSource: "grid",
      entityAdGroupCount: 1,
      entityAdsPerGroup: 3,
      entityPageCount: 3,
      scheduleFrequency: "immediately",
      scheduleStartDateOption: "custom",
      postDestination: "wordpress",
    });
    expect(posting?.frequency).toBe("immediately");

    const { date, source } = resolveBulkWordPressPublishDate({
      rowIndex: 0,
      schedule: {
        frequency: posting!.frequency,
        customInterval: posting!.customInterval,
        customStaggerOptimized: posting!.customStaggerOptimized,
        dayOfWeek: posting!.dayOfWeek,
        startDate: posting!.startDate,
        startTime: posting!.startTime,
        totalRows: 3,
      },
    });
    expect(source).toBe("calculated");
    expect(date.getTime()).toBeLessThanOrEqual(Date.now() + 30_000);
  });

  it("does not treat custom frequency + immediate start option as publish now", () => {
    const posting = buildEntityPageCreatorWordPressPosting(site, 3, {
      locationSource: "grid",
      entityAdGroupCount: 1,
      entityAdsPerGroup: 3,
      entityPageCount: 3,
      scheduleFrequency: "custom",
      scheduleStartDateOption: "immediate",
      scheduleCustomInterval: 9,
      scheduleStartTime: "09:00",
      postDestination: "wordpress",
    });
    expect(posting?.frequency).toBe("custom");
    const { date } = resolveBulkWordPressPublishDate({
      rowIndex: 0,
      schedule: {
        frequency: posting!.frequency,
        customInterval: posting!.customInterval,
        customStaggerOptimized: posting!.customStaggerOptimized,
        dayOfWeek: posting!.dayOfWeek,
        startDate: posting!.startDate,
        startTime: posting!.startTime,
        totalRows: 3,
      },
    });
    expect(date.getTime()).toBeGreaterThan(Date.now());
  });

  it("passes schedulePublishDays onto WordPress posting options", () => {
    const posting = buildEntityPageCreatorWordPressPosting(site, 3, {
      locationSource: "grid",
      entityAdGroupCount: 1,
      entityAdsPerGroup: 3,
      entityPageCount: 3,
      scheduleFrequency: "custom",
      scheduleStartDateOption: "custom",
      scheduleCustomStartDate: "2026-03-01",
      scheduleCustomInterval: 3,
      scheduleTimesPerMonth: 3,
      scheduleStartTime: "09:00",
      schedulePublishDays: [3, 10, 20],
      postDestination: "wordpress",
    });
    expect(posting?.publishDays).toEqual([3, 10, 20]);
    expect(posting?.timeZone).toBe("America/Edmonton");
  });

  it("keeps Jan 1 03:00 local on January when custom start is set", () => {
    const posting = buildEntityPageCreatorWordPressPosting(site, 1, {
      locationSource: "grid",
      entityAdGroupCount: 1,
      entityAdsPerGroup: 1,
      entityPageCount: 1,
      scheduleFrequency: "custom",
      scheduleStartDateOption: "custom",
      scheduleCustomStartDate: "2027-01-01",
      scheduleCustomInterval: 1,
      scheduleTimesPerMonth: 1,
      scheduleStartTime: "03:00",
      postDestination: "wordpress",
    });
    const { date } = resolveBulkWordPressPublishDate({
      rowIndex: 0,
      schedule: {
        frequency: posting!.frequency,
        customInterval: posting!.customInterval,
        customStaggerOptimized: posting!.customStaggerOptimized,
        dayOfWeek: posting!.dayOfWeek,
        startDate: posting!.startDate,
        startTime: posting!.startTime,
        totalRows: 1,
        timeZone: posting!.timeZone,
      },
      useCsvPublishDates: false,
    });
    expect(date.getUTCFullYear()).toBe(2027);
    expect(date.getUTCMonth()).toBe(0);
    expect(date.getUTCDate()).toBe(1);
    expect(date.getUTCHours()).toBeGreaterThanOrEqual(9);
  });
});
