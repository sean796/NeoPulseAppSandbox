import { describe, expect, it } from "vitest";
import { POSITION_CHECK_DEFAULT_FORM } from "@/components/position-check/position-check-types";
import { capOrganicByDomain } from "@/lib/position-check/organic-domain-cap";
import { normalizeSerpItems } from "@/lib/position-check/normalize-serp-items";
import { formToSerpRequest } from "@/lib/position-check/run-position-check";

/** Live-shaped DFS organics: domain=google.com + goto URL + website_name chip. */
const GOTO_ORGANICS_D10 = [
  {
    type: "organic",
    rank_group: 1,
    rank_absolute: 5,
    title: "Shades, Shutters & Blinds Installation Services in Edmonton",
    domain: "google.com",
    website_name: "Home Depot",
    url: "https://google.com/goto?url=CAESa",
  },
  {
    type: "organic",
    rank_group: 2,
    rank_absolute: 6,
    title: "Budget Blinds of Edmonton & St. Albert, AB",
    domain: "google.com",
    website_name: "Budget Blinds",
    url: "https://google.com/goto?url=CAESb",
  },
  {
    type: "organic",
    rank_group: 3,
    rank_absolute: 7,
    title: "Direct Home Blinds - Edmonton",
    domain: "google.com",
    website_name: "Direct Home Blinds",
    url: "https://google.com/goto?url=CAESc",
  },
  {
    type: "organic",
    rank_group: 4,
    rank_absolute: 8,
    title: "Sun Blinds Inc.: Best Window Blinds Store in Canada",
    domain: "google.com",
    website_name: "Sun Blinds Inc.",
    url: "https://google.com/goto?url=CAESd",
  },
  {
    type: "organic",
    rank_group: 5,
    rank_absolute: 9,
    title: "Custom Window Treatments Edmonton",
    domain: "google.com",
    website_name: "JJ Windows Covering",
    url: "https://google.com/goto?url=CAESe",
  },
  {
    type: "organic",
    rank_group: 6,
    rank_absolute: 10,
    title: "Bold Blinds: #1 Custom Window Blinds",
    domain: "google.com",
    website_name: "Bold Blinds",
    url: "https://google.com/goto?url=CAESf",
  },
  {
    type: "organic",
    rank_group: 7,
    rank_absolute: 11,
    title: "Blind Magic: Custom Blinds & Window Coverings Edmonton",
    domain: "google.com",
    website_name: "Blind Magic Window Coverings",
    url: "https://google.com/goto?url=CAESg",
  },
  {
    type: "organic",
    rank_group: 8,
    rank_absolute: 12,
    title: "Hunter Douglas Blinds Edmonton | Simply Smart Interiors",
    domain: "google.com",
    website_name: "Simply Smart Interiors",
    url: "https://google.com/goto?url=CAESh",
  },
];

const DIRECTORY_DUPES = [
  {
    type: "organic",
    rank_group: 1,
    title: "YP 1",
    domain: "google.com",
    website_name: "YellowPages.ca",
    url: "https://google.com/goto?url=yp1",
  },
  {
    type: "organic",
    rank_group: 2,
    title: "Yelp 1",
    domain: "google.com",
    website_name: "Yelp",
    url: "https://google.com/goto?url=y1",
  },
  {
    type: "organic",
    rank_group: 3,
    title: "Yelp 2",
    domain: "google.com",
    website_name: "Yelp",
    url: "https://google.com/goto?url=y2",
  },
  {
    type: "organic",
    rank_group: 4,
    title: "Yelp 3",
    domain: "google.com",
    website_name: "Yelp",
    url: "https://google.com/goto?url=y3",
  },
  {
    type: "organic",
    rank_group: 5,
    title: "Yelp 4",
    domain: "google.com",
    website_name: "Yelp",
    url: "https://google.com/goto?url=y4",
  },
  {
    type: "organic",
    rank_group: 6,
    title: "FB",
    domain: "google.com",
    website_name: "Facebook",
    url: "https://google.com/goto?url=fb",
  },
  {
    type: "organic",
    rank_group: 7,
    title: "HD",
    domain: "google.com",
    website_name: "Home Depot",
    url: "https://google.com/goto?url=hd",
  },
  {
    type: "organic",
    rank_group: 8,
    title: "Blind Magic",
    domain: "google.com",
    website_name: "Blind Magic Window Coverings",
    url: "https://google.com/goto?url=bm",
  },
  {
    type: "organic",
    rank_group: 9,
    title: "Budget Blinds",
    domain: "google.com",
    website_name: "Budget Blinds",
    url: "https://google.com/goto?url=bb",
  },
  {
    type: "organic",
    rank_group: 10,
    title: "Novo Blinds",
    domain: "google.com",
    website_name: "Novo Blinds",
    url: "https://google.com/goto?url=nb",
  },
];

describe("hollow SERP prevention", () => {
  it("keeps all distinct website_name chips from google.com/goto organics", () => {
    const normalized = normalizeSerpItems(GOTO_ORGANICS_D10, "blindmagic.com");
    const organics = normalized.filter((i) => i.type === "organic");
    expect(organics).toHaveLength(8);
    const unique = capOrganicByDomain(organics);
    expect(unique).toHaveLength(8);
    expect(unique.map((i) => i.websiteName)).toEqual([
      "Home Depot",
      "Budget Blinds",
      "Direct Home Blinds",
      "Sun Blinds Inc.",
      "JJ Windows Covering",
      "Bold Blinds",
      "Blind Magic Window Coverings",
      "Simply Smart Interiors",
    ]);
  });

  it("collapses Yelp dupes but keeps other sites (not hollow to directories only)", () => {
    const normalized = normalizeSerpItems(DIRECTORY_DUPES, "blindmagic.com");
    const unique = capOrganicByDomain(normalized.filter((i) => i.type === "organic"));
    expect(unique.map((i) => i.websiteName)).toEqual([
      "YellowPages.ca",
      "Yelp",
      "Facebook",
      "Home Depot",
      "Blind Magic Window Coverings",
      "Budget Blinds",
      "Novo Blinds",
    ]);
    expect(unique.length).toBeGreaterThanOrEqual(7);
  });

  it("never lets form depth drop below 50 (packs eat slots)", () => {
    const req = formToSerpRequest({
      ...POSITION_CHECK_DEFAULT_FORM,
      depth: 10,
      locationCity: "Edmonton",
      locationRegion: "Alberta",
      locationCountry: "Canada",
    });
    expect(req.depth).toBeGreaterThanOrEqual(50);
  });

  it("defaults SE domain to google.ca for Canada", () => {
    const req = formToSerpRequest({
      ...POSITION_CHECK_DEFAULT_FORM,
      locationCity: "Edmonton",
      locationRegion: "Alberta",
      locationCountry: "Canada",
      seDomain: "",
    });
    expect(req.se_domain).toBe("google.ca");
  });

  it("keeps Blind Magic organic from google.ca/goto and flags client hit", () => {
    const items = normalizeSerpItems(
      [
        {
          type: "organic",
          rank_group: 1,
          title: "Yelp list",
          domain: "google.ca",
          website_name: "Yelp",
          url: "https://google.ca/goto?url=a",
          breadcrumb: "https://www.yelp.ca › search",
        },
        {
          type: "organic",
          rank_group: 5,
          title: "Blind Magic: Custom Blinds Edmonton",
          domain: "google.ca",
          website_name: "Blind Magic Window Coverings",
          url: "https://google.ca/goto?url=bm",
          breadcrumb: "https://blindmagic.com › location › edmonton",
        },
        {
          type: "organic",
          rank_group: 6,
          title: "Another goto",
          domain: "google.ca",
          website_name: "Sun Blinds Inc.",
          url: "https://google.ca/goto?url=sun",
          breadcrumb: "https://sunblinds.ca ›",
        },
      ],
      "blindmagic.com",
    );
    const organics = items.filter((i) => i.type === "organic");
    expect(organics).toHaveLength(3);
    const unique = capOrganicByDomain(organics);
    expect(unique).toHaveLength(3);
    const bm = unique.find((i) => i.websiteName.includes("Blind Magic"));
    expect(bm).toBeTruthy();
    expect(bm?.isClientHit).toBe(true);
    expect(bm?.domain).toBe("blindmagic.com");
    expect(bm?.url).toContain("blindmagic.com");
  });
});
