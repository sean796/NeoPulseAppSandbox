import { describe, expect, it } from "vitest";
import { hostMatchesClient, normalizeHost } from "@/lib/position-check/match-client-domain";

describe("match-client-domain", () => {
  it("normalizes hosts and strips www", () => {
    expect(normalizeHost("https://www.shutterspot.com/blinds/")).toBe("shutterspot.com");
    expect(normalizeHost("shutterspot.com")).toBe("shutterspot.com");
    expect(normalizeHost("WWW.ShutterSpot.com")).toBe("shutterspot.com");
  });

  it("matches apex and subdomains", () => {
    expect(hostMatchesClient("https://shutterspot.com/a", "shutterspot.com")).toBe(true);
    expect(hostMatchesClient("https://www.shutterspot.com/a", "shutterspot.com")).toBe(true);
    expect(hostMatchesClient("https://blog.shutterspot.com/a", "shutterspot.com")).toBe(true);
    expect(hostMatchesClient("https://blindmagic.com/a", "shutterspot.com")).toBe(false);
  });
});
