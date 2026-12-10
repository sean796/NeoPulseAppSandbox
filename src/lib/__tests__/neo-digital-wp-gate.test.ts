import { describe, expect, it } from "vitest";
import {
  isNeoDigitalWpGatedHost,
  isPublicReportingPath,
  stripAuthParamFromUrl,
  buildNeoDigitalWpGateUrl,
  NEO_PULSE_WP_AUTH_PARAM,
} from "@/lib/neo-digital-wp-gate";

describe("neo-digital-wp-gate", () => {
  it("gates pulse hosts only", () => {
    expect(isNeoDigitalWpGatedHost("pulse.neodigital.ca")).toBe(true);
    expect(isNeoDigitalWpGatedHost("neo-pulse-static.onrender.com")).toBe(true);
    expect(isNeoDigitalWpGatedHost("neodigital.ca")).toBe(false);
    expect(isNeoDigitalWpGatedHost("localhost")).toBe(false);
  });

  it("marks reporting hub paths public", () => {
    expect(isPublicReportingPath("/white-label")).toBe(true);
    expect(isPublicReportingPath("/white-label/blind-magic")).toBe(true);
    expect(isPublicReportingPath("/client/blind-magic")).toBe(true);
    expect(isPublicReportingPath("/reporting")).toBe(true);
    expect(isPublicReportingPath("/reporting/blind-magic")).toBe(true);
    expect(isPublicReportingPath("/dashboard")).toBe(false);
    expect(isPublicReportingPath("/")).toBe(false);
  });

  it("builds gate URL and strips auth param", () => {
    const gate = buildNeoDigitalWpGateUrl("https://pulse.neodigital.ca/dashboard");
    expect(gate.startsWith("https://neodigital.ca/neo-pulse-auth/")).toBe(true);
    expect(gate).toContain("return=");
    expect(stripAuthParamFromUrl(`https://pulse.neodigital.ca/?${NEO_PULSE_WP_AUTH_PARAM}=abc&x=1`)).toBe(
      "/?x=1",
    );
  });
});
