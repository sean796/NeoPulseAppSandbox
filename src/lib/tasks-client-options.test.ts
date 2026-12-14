import { describe, expect, it } from "vitest";
import {
  NEO_PULSE_DEV_SITE_ID,
  NEO_PULSE_DEV_SITE_NAME,
  buildTaskClientOptions,
  taskClientDisplayName,
} from "@/lib/tasks-client-options";

describe("tasks-client-options", () => {
  it("puts Neo Pulse first and includes seed portfolio clients", () => {
    const options = buildTaskClientOptions([]);
    expect(options[0]).toEqual({ id: NEO_PULSE_DEV_SITE_ID, name: NEO_PULSE_DEV_SITE_NAME });
    expect(options.some((row) => row.name === "Blind Magic")).toBe(true);
    expect(options.some((row) => row.name === "DM Interiors")).toBe(true);
    expect(options.some((row) => row.name === "Night & Day Decor")).toBe(true);
    expect(options.some((row) => row.name === "Custom Shades of London")).toBe(true);
    expect(options.some((row) => row.name === "Tailored Interiors")).toBe(true);
    expect(options.length).toBeGreaterThan(10);
  });

  it("lets live Integrations names override seed labels", () => {
    const options = buildTaskClientOptions([
      { id: "wp-1791924906059-1", name: "Blind Magic Live" },
    ]);
    expect(options.find((row) => row.id === "wp-1791924906059-1")?.name).toBe("Blind Magic Live");
  });

  it("resolves Neo Pulse display name", () => {
    const options = buildTaskClientOptions([]);
    expect(taskClientDisplayName(NEO_PULSE_DEV_SITE_ID, options)).toBe(NEO_PULSE_DEV_SITE_NAME);
  });
});
