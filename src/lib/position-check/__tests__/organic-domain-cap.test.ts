import { describe, expect, it } from "vitest";
import type { NormalizedSerpItem } from "@/components/position-check/position-check-types";
import {
  capOrganicByDomain,
  organicDomainKey,
  organicItemDomainKey,
} from "@/lib/position-check/organic-domain-cap";

function organic(
  partial: Partial<NormalizedSerpItem> & { id: string; domain: string },
): NormalizedSerpItem {
  return {
    id: partial.id,
    type: partial.type ?? "organic",
    rankAbsolute: null,
    rankGroup: null,
    title: partial.title ?? partial.id,
    url: partial.url ?? `https://${partial.domain}/`,
    domain: partial.domain,
    websiteName: "",
    breadcrumb: "",
    favicon: "",
    snippet: "",
    isClientHit: false,
    phone: "",
    address: "",
    openStatus: "",
    rating: null,
    votes: null,
    thumbnails: [],
    adExtensions: [],
    sitelinks: [],
    localItems: [],
    paaItems: [],
    relatedQueries: [],
    shoppingProducts: [],
    price: "",
    priceWas: "",
    merchant: "",
    category: "",
    mapUrl: "",
    ...partial,
  };
}

describe("organicDomainKey", () => {
  it("folds subdomains into the apex host", () => {
    expect(organicDomainKey("edmonton.yellowpages.ca")).toBe("yellowpages.ca");
    expect(organicDomainKey("www.yellowpages.ca")).toBe("yellowpages.ca");
    expect(organicDomainKey("https://m.yelp.com/biz/x")).toBe("yelp.com");
    expect(organicDomainKey("stores.homedepot.ca")).toBe("homedepot.ca");
  });

  it("keeps ccTLD twins as separate apex hosts", () => {
    expect(organicDomainKey("https://yelp.com/biz/x")).toBe("yelp.com");
    expect(organicDomainKey("https://www.yelp.ca/biz/x")).toBe("yelp.ca");
  });

  it("keeps multi-part TLD brands intact", () => {
    expect(organicDomainKey("www.bbc.co.uk")).toBe("bbc.co.uk");
    expect(organicDomainKey("shop.example.com.au")).toBe("example.com.au");
  });
});

describe("organicItemDomainKey", () => {
  it("uses breadcrumb host when DFS domain is google.com/goto", () => {
    const item = organic({
      id: "yp1",
      domain: "google.com",
      url: "https://google.com/goto?url=CAES",
      breadcrumb: "https://www.yellowpages.ca › search › Downtown",
      websiteName: "YellowPages.ca",
    });
    expect(organicItemDomainKey(item)).toBe("yellowpages.ca");
  });

  it("keeps distinct sites that all redirect through google.com", () => {
    const items = [
      organic({
        id: "yp",
        domain: "google.com",
        url: "https://google.com/goto?url=a",
        breadcrumb: "https://www.yellowpages.ca › search",
      }),
      organic({
        id: "yelp",
        domain: "google.com",
        url: "https://google.com/goto?url=b",
        breadcrumb: "https://m.yelp.com › Home Services",
      }),
      organic({
        id: "hd",
        domain: "google.com",
        url: "https://google.com/goto?url=c",
        breadcrumb: "https://stores.homedepot.ca › edmonton",
      }),
      organic({
        id: "yp2",
        domain: "google.com",
        url: "https://google.com/goto?url=d",
        breadcrumb: "https://www.yellowpages.ca › search › other",
      }),
    ];
    expect(capOrganicByDomain(items).map((i) => i.id)).toEqual(["yp", "yelp", "hd"]);
  });
});

describe("capOrganicByDomain", () => {
  it("keeps yelp.com and yelp.ca as separate rows", () => {
    const items = [
      organic({ id: "y1", domain: "www.yelp.com", title: "TOP 10 BEST 1" }),
      organic({ id: "y2", domain: "yelp.com", title: "TOP 10 BEST 2" }),
      organic({ id: "y3", domain: "yelp.ca", title: "TOP 10 BEST 3" }),
      organic({ id: "o1", domain: "other.com", title: "Other" }),
      organic({ id: "y4", domain: "m.yelp.com", title: "TOP 10 BEST 4" }),
    ];
    const capped = capOrganicByDomain(items);
    expect(capped.map((i) => i.id)).toEqual(["y1", "y3", "o1"]);
  });

  it("collapses YellowPages city subdomains to one row", () => {
    const items = [
      organic({ id: "yp1", domain: "yellowpages.ca" }),
      organic({ id: "yp2", domain: "edmonton.yellowpages.ca" }),
      organic({ id: "yp3", domain: "www.yellowpages.ca" }),
      organic({ id: "bm", domain: "blindmagic.com" }),
    ];
    expect(capOrganicByDomain(items).map((i) => i.id)).toEqual(["yp1", "bm"]);
  });

  it("keeps a full mixed page of organics", () => {
    const items = Array.from({ length: 12 }, (_, i) =>
      organic({ id: `r${i}`, domain: `site${i}.com` }),
    );
    expect(capOrganicByDomain(items)).toHaveLength(12);
  });

  it("passes through non-organic rows and still unique-caps organics", () => {
    const paa = organic({ id: "paa", domain: "google.com", type: "people_also_ask" });
    const items = [
      organic({ id: "y1", domain: "yelp.com" }),
      paa,
      organic({ id: "y2", domain: "yelp.ca" }),
    ];
    const capped = capOrganicByDomain(items);
    expect(capped.map((i) => i.id)).toEqual(["y1", "paa", "y2"]);
  });

  it("keeps separate DFS goto rows when domain cannot be recovered", () => {
    const items = Array.from({ length: 12 }, (_, i) =>
      organic({
        id: `goto-${i}`,
        domain: "google.com",
        url: `https://google.com/goto?url=${i}`,
        title: `Result ${i}`,
      }),
    );
    expect(capOrganicByDomain(items)).toHaveLength(12);
    expect(capOrganicByDomain(items).slice(0, 10)).toHaveLength(10);
  });

  it("does not hollow a typical local SERP of distinct apex hosts", () => {
    const items = [
      organic({ id: "1", domain: "yelp.com" }),
      organic({ id: "2", domain: "yellowpages.ca" }),
      organic({ id: "3", domain: "homedepot.ca" }),
      organic({ id: "4", domain: "facebook.com" }),
      organic({ id: "5", domain: "blindmagic.com" }),
      organic({ id: "6", domain: "bbb.org" }),
      organic({ id: "7", domain: "angi.com" }),
      organic({ id: "8", domain: "homestars.com" }),
      organic({ id: "9", domain: "yelp.ca" }),
      organic({ id: "10", domain: "reddit.com" }),
    ];
    expect(capOrganicByDomain(items)).toHaveLength(10);
  });
});
