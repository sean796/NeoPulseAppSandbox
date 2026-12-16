import { describe, expect, it } from "vitest";
import type { NormalizedSerpItem } from "@/components/position-check/position-check-types";
import {
  capOrganicByDomain,
  organicBrandKey,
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

  it("keeps multi-part TLD brands intact", () => {
    expect(organicDomainKey("www.bbc.co.uk")).toBe("bbc.co.uk");
    expect(organicDomainKey("shop.example.com.au")).toBe("example.com.au");
  });
});

describe("organicItemDomainKey", () => {
  it("keys by website name so duplicate Yelp cards collapse", () => {
    const a = organic({
      id: "y1",
      domain: "google.com",
      url: "https://google.com/goto?url=a",
      websiteName: "Yelp",
      breadcrumb: "https://google.com › goto",
    });
    const b = organic({
      id: "y2",
      domain: "yelp.com",
      url: "https://www.yelp.com/search",
      websiteName: "Yelp",
    });
    expect(organicItemDomainKey(a)).toBe("site:yelp");
    expect(organicItemDomainKey(b)).toBe("site:yelp");
  });

  it("uses brand SLD when DFS domain is google.com/goto and name is empty", () => {
    const item = organic({
      id: "yp1",
      domain: "google.com",
      url: "https://google.com/goto?url=CAES",
      breadcrumb: "https://www.yellowpages.ca › search › Downtown",
    });
    expect(organicItemDomainKey(item)).toBe("brand:yellowpages");
  });

  it("keys host-like website_name YellowPages.ca as brand", () => {
    const item = organic({
      id: "yp1",
      domain: "google.com",
      url: "https://google.com/goto?url=CAES",
      websiteName: "YellowPages.ca",
    });
    expect(organicItemDomainKey(item)).toBe("brand:yellowpages");
  });

  it("folds yelp.ca and m.yelp.com when websiteName is the domain fallback", () => {
    const a = organic({
      id: "y1",
      domain: "yelp.ca",
      websiteName: "yelp.ca",
      url: "https://www.yelp.ca/search",
    });
    const b = organic({
      id: "y2",
      domain: "m.yelp.com",
      websiteName: "m.yelp.com",
      url: "https://m.yelp.com/search",
    });
    expect(organicItemDomainKey(a)).toBe("brand:yelp");
    expect(organicItemDomainKey(b)).toBe("brand:yelp");
  });

  it("does not treat Inc. names as hosts", () => {
    expect(
      organicItemDomainKey(
        organic({
          id: "sun",
          domain: "google.ca",
          websiteName: "Sun Blinds Inc.",
          url: "https://google.ca/goto?url=x",
        }),
      ),
    ).toBe("site:sunblindsinc");
  });

  it("does not collapse unresolved google.ca gotos onto one key", () => {
    const items = [
      organic({
        id: "g1",
        domain: "google.ca",
        url: "https://google.ca/goto?url=1",
        websiteName: "",
        title: "One",
      }),
      organic({
        id: "g2",
        domain: "google.ca",
        url: "https://google.ca/goto?url=2",
        websiteName: "",
        title: "Two",
      }),
    ];
    expect(capOrganicByDomain(items)).toHaveLength(2);
  });
});

describe("organicBrandKey", () => {
  it("maps cross-TLD hosts to one brand", () => {
    expect(organicBrandKey("yelp.ca")).toBe("brand:yelp");
    expect(organicBrandKey("m.yelp.com")).toBe("brand:yelp");
    expect(organicBrandKey("edmonton.yellowpages.ca")).toBe("brand:yellowpages");
  });
});

describe("capOrganicByDomain", () => {
  it("keeps one card per Google site name", () => {
    const items = [
      organic({
        id: "yp1",
        domain: "yellowpages.ca",
        websiteName: "YellowPages.ca",
        title: "YP 1",
      }),
      organic({
        id: "y1",
        domain: "yelp.com",
        websiteName: "Yelp",
        title: "Yelp 1",
      }),
      organic({
        id: "yp2",
        domain: "edmonton.yellowpages.ca",
        websiteName: "YellowPages.ca",
        title: "YP 2",
      }),
      organic({
        id: "y2",
        domain: "yelp.ca",
        websiteName: "Yelp",
        title: "Yelp 2",
      }),
      organic({
        id: "y3",
        domain: "m.yelp.com",
        websiteName: "Yelp",
        title: "Yelp 3",
      }),
      organic({
        id: "hd",
        domain: "homedepot.ca",
        websiteName: "Home Depot",
        title: "HD",
      }),
      organic({
        id: "fb",
        domain: "facebook.com",
        websiteName: "Facebook",
        title: "FB",
      }),
    ];
    expect(capOrganicByDomain(items).map((i) => i.id)).toEqual([
      "yp1",
      "y1",
      "hd",
      "fb",
    ]);
  });

  it("keeps a full mixed page of distinct sites", () => {
    const items = Array.from({ length: 12 }, (_, i) =>
      organic({
        id: `r${i}`,
        domain: `site${i}.com`,
        websiteName: `Site ${i}`,
      }),
    );
    expect(capOrganicByDomain(items)).toHaveLength(12);
  });

  it("keeps separate DFS goto rows when domain and name cannot be recovered", () => {
    const items = Array.from({ length: 12 }, (_, i) =>
      organic({
        id: `goto-${i}`,
        domain: "google.com",
        url: `https://google.com/goto?url=${i}`,
        title: `Result ${i}`,
      }),
    );
    expect(capOrganicByDomain(items)).toHaveLength(12);
  });

  it("passes through non-organic rows", () => {
    const paa = organic({ id: "paa", domain: "google.com", type: "people_also_ask" });
    const items = [
      organic({ id: "y1", domain: "yelp.com", websiteName: "Yelp" }),
      paa,
      organic({ id: "y2", domain: "yelp.ca", websiteName: "Yelp" }),
    ];
    expect(capOrganicByDomain(items).map((i) => i.id)).toEqual(["y1", "paa"]);
  });
});
