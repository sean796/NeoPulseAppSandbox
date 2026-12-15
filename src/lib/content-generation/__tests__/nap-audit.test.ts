import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WordPressSite } from "@/components/integrations/types";
import {
  NAP_AUDIT_STEP_LABEL,
  NAP_LINK_ATTR,
  buildNapLocationRows,
  ensureCommunicationLinksInHtml,
  pickLocationForContext,
  runNapAudit,
} from "../nap-audit";
import { sanitizeContentForUpload } from "@/lib/content-generation/content-sanitizer";
import {
  clearBulkGenerationWpInventoryCache,
  setBulkGenerationWpInventoryEntry,
} from "@/lib/bulk/bulk-generation-inventory-cache-store";

const siteWithNap: WordPressSite = {
  id: "bm-test",
  name: "Blind Magic",
  siteUrl: "https://blindmagic.com",
  username: "",
  appPassword: "",
  connectedAt: 0,
  napInfo: {
    name: "Blind Magic",
    address: "10615 170 St NW",
    phone: "(780) 484-2390",
    email: "info@blindmagic.com",
    locations: [
      {
        id: "loc-1",
        name: "Blind Magic - Edmonton",
        address: "10615 170 St NW",
        city: "Edmonton",
        state: "AB",
        zip: "T5P 4W2",
        phone: "(780) 484-2390",
        email: "info@blindmagic.com",
        isDefault: true,
      },
    ],
  },
  locations: [
    {
      id: "loc-1",
      name: "Blind Magic - Edmonton",
      address: "10615 170 St NW",
      city: "Edmonton",
      state: "AB",
      zip: "T5P 4W2",
      phone: "(780) 484-2390",
      email: "info@blindmagic.com",
      isDefault: true,
    },
  ],
};

describe("buildNapLocationRows", () => {
  it("pairs street with city from profile locations", () => {
    const rows = buildNapLocationRows(siteWithNap);
    expect(rows).toHaveLength(1);
    expect(rows[0].fullAddress).toBe("10615 170 St NW, Edmonton, AB T5P 4W2");
    expect(rows[0].phone).toBe("(780) 484-2390");
  });
});

describe("pickLocationForContext", () => {
  it("prefers the location whose city appears in the paragraph", () => {
    const rows = buildNapLocationRows(siteWithNap);
    const hit = pickLocationForContext(rows, "Showroom in Edmonton for zebra shades");
    expect(hit?.city).toBe("Edmonton");
  });
});

describe("runNapAudit", () => {
  beforeEach(() => {
    clearBulkGenerationWpInventoryCache();
  });

  it("links a matching phone and address and reports the step", () => {
    const progress: string[] = [];
    const html =
      "<p>Blind Magic operates from our showroom at 10615 170 St NW, Edmonton, AB T5P 4W2, or dial (780) 484-2390.</p>";
    const out = runNapAudit({
      html,
      site: siteWithNap,
      onProgress: (message) => progress.push(message),
    });
    expect(progress).toEqual([NAP_AUDIT_STEP_LABEL]);
    expect(out).toContain('href="tel:7804842390"');
    expect(out).toContain("(780) 484-2390");
    expect(out).toContain(`${NAP_LINK_ATTR}="1"`);
    expect(out).toContain("10615 170 St NW, Edmonton, AB T5P 4W2");
    expect(out).toContain("google.com/maps/search");
  });

  it("rewrites an off-profile phone and street to the profile location", () => {
    const html =
      "<p>Visit us in Edmonton at 999 Fake Street Ave, or call (403) 555-0100 for measures.</p>";
    const out = runNapAudit({ html, site: siteWithNap });
    expect(out).toContain("(780) 484-2390");
    expect(out).toContain('href="tel:7804842390"');
    expect(out).not.toContain("(403) 555-0100");
    expect(out).toContain("10615 170 St NW, Edmonton, AB T5P 4W2");
    expect(out).not.toContain("999 Fake Street Ave");
  });

  it("wraps a profile email as mailto", () => {
    const html = "<p>Email info@blindmagic.com for a quote.</p>";
    const out = runNapAudit({ html, site: siteWithNap });
    expect(out).toContain('href="mailto:info@blindmagic.com"');
  });

  it("links address to a service-area page when inventory has a city match", () => {
    setBulkGenerationWpInventoryEntry({
      siteId: "bm-test",
      fetchedAt: Date.now(),
      rows: [
        {
          id: 10,
          slug: "edmonton",
          url: "https://blindmagic.com/service-area/edmonton/",
          collection: "service-area",
          fields: {
            title: "Edmonton Window Treatments",
            meta: "",
            keyword: "",
          },
        },
      ],
    });
    const html =
      "<p>Showroom at 10615 170 St NW, Edmonton, AB T5P 4W2 for zebra shades.</p>";
    const out = runNapAudit({ html, site: siteWithNap });
    expect(out).toContain('href="https://blindmagic.com/service-area/edmonton/"');
    expect(out).toContain(`${NAP_LINK_ATTR}="1"`);
    expect(out).not.toContain("google.com/maps");
  });

  it("does not invent NAP when the profile is empty; still wraps phone and email", () => {
    const empty: WordPressSite = {
      id: "empty",
      name: "Empty Co",
      siteUrl: "https://example.com",
      username: "",
      appPassword: "",
      connectedAt: 0,
    };
    const html =
      "<p>Call (780) 484-2390 or email hello@example.com about 10615 170 St NW.</p>";
    const out = runNapAudit({ html, site: empty });
    expect(out).toContain('href="tel:7804842390"');
    expect(out).toContain('href="mailto:hello@example.com"');
    expect(out).toContain("10615 170 St NW");
    expect(out).not.toContain(NAP_LINK_ATTR);
  });

  it("leaves content inside existing anchors alone", () => {
    const html =
      '<p>Book our <a href="https://blindmagic.com/custom-measures/">Custom Measures</a> or dial (780) 484-2390.</p>';
    const out = runNapAudit({ html, site: siteWithNap });
    expect(out).toContain('href="https://blindmagic.com/custom-measures/"');
    expect(out).toContain(">Custom Measures</a>");
    expect(out).toContain('href="tel:7804842390"');
  });

});

describe("ensureCommunicationLinksInHtml", () => {
  it("wraps bare phone and email as tel and mailto links", () => {
    const html =
      "<p>Reach our office directly at +1-587-416-4130 or email hello@neodigital.ca.</p>";
    const out = ensureCommunicationLinksInHtml(html);
    expect(out).toContain('href="tel:15874164130"');
    expect(out).toContain("+1-587-416-4130");
    expect(out).toContain('href="mailto:hello@neodigital.ca"');
    expect(out).not.toContain(NAP_LINK_ATTR);
  });

  it("leaves existing anchors alone", () => {
    const html =
      '<p>Call <a href="tel:15874164130">+1-587-416-4130</a> or visit <a href="https://neodigital.ca/">Neo Digital</a>.</p>';
    const out = ensureCommunicationLinksInHtml(html);
    expect(out).toContain('href="tel:15874164130"');
    expect(out).toContain('href="https://neodigital.ca/"');
    expect(out.match(/href="tel:15874164130"/g)?.length).toBe(1);
  });
});

describe("sanitizeContentForUpload keeps NAP links", () => {
  it("keeps a Maps nap-link through the external strip", () => {
    const html =
      '<p>Visit <a href="https://www.google.com/maps/search/?api=1&amp;query=10615+170+St+NW" data-nap-link="1">10615 170 St NW, Edmonton, AB T5P 4W2</a>.</p>';
    const out = sanitizeContentForUpload(html, "https://blindmagic.com");
    expect(out).toContain("google.com/maps/search");
    expect(out).toContain(NAP_LINK_ATTR);
  });

  it("keeps a service-area nap-link that is not in the blog catalog", () => {
    const html =
      '<p>Visit <a href="https://blindmagic.com/service-area/edmonton/" data-nap-link="1">10615 170 St NW, Edmonton, AB T5P 4W2</a>.</p>';
    const out = sanitizeContentForUpload(html, "https://blindmagic.com", [
      {
        id: 1,
        slug: "blog-post",
        title: "Blog",
        excerpt: "",
        link: "https://blindmagic.com/blog/zebra/",
        date_gmt: "2026-01-01",
      },
    ]);
    expect(out).toContain('href="https://blindmagic.com/service-area/edmonton/"');
    expect(out).toContain(NAP_LINK_ATTR);
  });
});
