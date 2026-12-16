import { describe, expect, it } from "vitest";
import { POSITION_CHECK_DEFAULT_FORM } from "@/components/position-check/position-check-types";
import {
  buildPositionCheckSummary,
  normalizeMapsRawPlaces,
  normalizeSerpItems,
} from "@/lib/position-check/normalize-serp-items";
import { formToSerpRequest } from "@/lib/position-check/run-position-check";

describe("normalize-serp-items", () => {
  it("flags client organic hits and builds summary ranks", () => {
    const items = normalizeSerpItems(
      [
        {
          type: "organic",
          rank_group: 3,
          rank_absolute: 5,
          title: "Blind Spot",
          url: "https://www.shutterspot.com/blinds-near-me/",
          domain: "www.shutterspot.com",
          website_name: "Blind Spot",
          description: "Custom blinds in Sacramento",
          favicon: "https://www.shutterspot.com/favicon.ico",
        },
        {
          type: "organic",
          rank_group: 1,
          rank_absolute: 1,
          title: "Competitor",
          url: "https://example.com/",
          domain: "example.com",
          description: "Other",
        },
        {
          type: "local_pack",
          rank_group: 1,
          items: [
            {
              title: "Blind Spot Shop",
              url: "https://shutterspot.com/",
              rating: { value: 4.9, votes_count: 120 },
              address: "Sacramento, CA",
              phone: "+1 555",
              gps_coordinates: { latitude: 38.58, longitude: -121.49 },
            },
          ],
        },
        {
          type: "people_also_ask",
          items: [{ title: "How much do blinds cost?", description: "Usually $200+" }],
        },
        {
          type: "related_searches",
          items: [{ title: "shutters near me" }],
        },
        {
          type: "paid",
          title: "Ad blinds",
          url: "https://ads.example.com/",
          domain: "ads.example.com",
          description: "Sale",
          links: [{ title: "Free install", url: "https://ads.example.com/install" }],
        },
      ],
      "shutterspot.com",
    );

    expect(items.filter((i) => i.type === "organic")).toHaveLength(2);
    const client = items.find((i) => i.isClientHit && i.type === "organic");
    expect(client?.rankGroup).toBe(3);
    expect(client?.websiteName).toBe("Blind Spot");
    expect(items.some((i) => i.type === "local_pack" && i.isClientHit)).toBe(true);
    const pack = items.find((i) => i.type === "local_pack");
    expect(pack?.localItems[0]?.latitude).toBe(38.58);
    expect(pack?.localItems[0]?.phone).toBe("+1 555");
    expect(items.find((i) => i.type === "people_also_ask")?.paaItems[0]?.question).toBe(
      "How much do blinds cost?",
    );
    expect(items.find((i) => i.type === "paid")?.adExtensions[0]?.title).toBe("Free install");

    const summary = buildPositionCheckSummary(items, 123456, "https://check.example");
    expect(summary.bestOrganicRank).toBe(3);
    expect(summary.bestLocalPackRank).toBe(1);
    expect(summary.bestAiOverviewRank).toBeNull();
    expect(summary.clientHitCount).toBeGreaterThanOrEqual(2);
    expect(summary.seResultsCount).toBe(123456);
    expect(summary.checkUrl).toBe("https://check.example");
  });

  it("summarizes AI Overview rank when the block is present", () => {
    const items = normalizeSerpItems(
      [
        {
          type: "ai_overview",
          rank_absolute: 1,
          rank_group: 1,
          markdown: "Blinds overview",
          references: [
            {
              type: "ai_overview_reference",
              source: "Blind Magic",
              url: "https://blindmagic.com/blinds",
              title: "Blinds",
            },
          ],
        },
      ],
      "blindmagic.com",
    );
    const summary = buildPositionCheckSummary(items, 10, "https://check.example");
    expect(summary.bestAiOverviewRank).toBe(1);
    expect(summary.clientHitCount).toBeGreaterThanOrEqual(1);
  });

  it("keeps unknown item types with title + URL as organic listings", () => {
    const items = normalizeSerpItems(
      [{ type: "answer_box", title: "Answer hit", url: "https://example.com/c" }],
      "shutterspot.com",
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.type).toBe("organic");
    expect(items[0]?.title).toBe("Answer hit");
  });

  it("drops Images and video packs so they never become blue links", () => {
    const items = normalizeSerpItems(
      [
        { type: "images", title: "Images", items: [{ url: "https://img.example/a.jpg" }] },
        { type: "images", title: "Images" },
        { type: "video", title: "Videos" },
        { type: "carousel", title: "Carousel hit", url: "https://example.com/c" },
        {
          type: "organic",
          title: "Real blinds shop",
          url: "https://blindmagic.com/",
          domain: "blindmagic.com",
        },
      ],
      "blindmagic.com",
    );
    expect(items.map((i) => i.title)).toEqual(["Real blinds shop"]);
  });

  it("skips unknown item types with no title or url", () => {
    const items = normalizeSerpItems([{ type: "answer_box" }], "shutterspot.com");
    expect(items).toEqual([]);
  });

  it("skips title-only packs without a URL (e.g. Images chrome)", () => {
    const items = normalizeSerpItems(
      [{ type: "weird_pack", title: "Images" }],
      "blindmagic.com",
    );
    expect(items).toEqual([]);
  });

  it("recovers real domain from breadcrumb when DFS uses google.com/goto", () => {
    const items = normalizeSerpItems(
      [
        {
          type: "organic",
          title: "Window Shade & Blind Stores",
          url: "https://google.com/goto?url=CAES",
          domain: "google.com",
          breadcrumb: "https://www.yellowpages.ca › search › Downtown",
          website_name: "YellowPages.ca",
        },
        {
          type: "organic",
          title: "Yelp blinds",
          url: "https://google.com/goto?url=CAES2",
          domain: "google.com",
          breadcrumb: "https://www.yelp.com › Edmonton",
          website_name: "Yelp",
        },
        {
          type: "organic",
          title: "Blind Magic Window Coverings",
          url: "https://google.com/goto?url=CAES3",
          domain: "google.com",
          breadcrumb: "https://blindmagic.com › blinds-edmonton",
          website_name: "Blind Magic",
        },
      ],
      "blindmagic.com",
    );
    expect(items.map((i) => i.domain)).toEqual([
      "yellowpages.ca",
      "yelp.com",
      "blindmagic.com",
    ]);
    expect(items.filter((i) => i.isClientHit).map((i) => i.domain)).toEqual([
      "blindmagic.com",
    ]);
  });

  it("builds Places from consecutive single-place local_pack rows", () => {
    const items = normalizeSerpItems(
      [
        {
          type: "local_pack",
          title: "Blind Magic Window Coverings",
          url: "https://blindmagic.com/",
          domain: "blindmagic.com",
          phone: "(780) 484-2390",
          description: "10615 170 St NW · (780) 484-2390\nOpen · Closes 5 p.m.\n\"Great\"",
          rating: { value: 4.9, votes_count: 538 },
        },
        {
          type: "local_pack",
          title: "Bold Blinds",
          url: "http://boldblinds.ca/",
          domain: "boldblinds.ca",
          phone: "(587) 838-2653",
          description: "9932 70 Ave NW · (587) 838-2653\nOpen · Closes 4:30 p.m.",
          rating: { value: 4.9, votes_count: 293 },
        },
      ],
      "blindmagic.com",
    );
    const pack = items.find((i) => i.type === "local_pack");
    expect(pack?.localItems).toHaveLength(2);
    expect(pack?.localItems[0]?.title).toBe("Blind Magic Window Coverings");
    expect(pack?.localItems[0]?.address).toBe("10615 170 St NW");
    expect(pack?.localItems[0]?.isClientHit).toBe(true);
    expect(pack?.localItems[1]?.title).toBe("Bold Blinds");
  });

  it("defaults request to Maps + AI Overview without requiring coordinates", () => {
    const req = formToSerpRequest({
      ...POSITION_CHECK_DEFAULT_FORM,
      locationCity: "Edmonton",
      locationRegion: "Alberta",
      locationCountry: "Canada",
    });
    expect(req.include_maps).toBe(true);
    expect(req.load_async_ai_overview).toBe(true);
    // Edmonton GPS + near-me city pin (literal "near me" alone is hollow on DFS).
    expect(req.location_code).toBe(1001808);
    expect(req.location_coordinate).toBe("53.5461,-113.4938,5000");
    expect(req.location_name).toBe("Edmonton,Alberta,Canada");
    expect(req.keyword).toBe("blinds near Edmonton");
    expect(req.depth).toBeGreaterThanOrEqual(40);
  });

  it("maps shopping sale price, list price, and local category", () => {
    const items = normalizeSerpItems(
      [
        {
          type: "shopping",
          items: [
            {
              title: "Cordless blinds",
              url: "https://shop.example/blinds",
              price: { current: "$89.00", regular_price: "$120.00" },
              seller: "Home Depot",
              image: "https://shop.example/img.jpg",
            },
            {
              title: "Roller shade",
              url: "https://shop.example/shade",
              price: { current: "$45" },
              merchant: "Home Depot",
              thumbnail: "https://shop.example/shade.jpg",
            },
          ],
        },
        {
          type: "local_pack",
          items: [
            {
              title: "Local Shop",
              url: "https://local.example/",
              category: "Window treatment store",
              gps_coordinates: { latitude: 53.5, longitude: -113.5 },
            },
          ],
        },
      ],
      "shutterspot.com",
    );
    const shop = items.find((i) => i.type === "shopping");
    expect(shop?.shoppingProducts[0]?.price).toBe("$89.00");
    expect(shop?.shoppingProducts[0]?.priceWas).toBe("$120.00");
    expect(shop?.shoppingProducts[0]?.merchant).toBe("Home Depot");
    expect(items.find((i) => i.type === "local_pack")?.localItems[0]?.category).toBe(
      "Window treatment store",
    );
  });

  it("groups top-level local_pack rows and attaches map URL", () => {
    const items = normalizeSerpItems(
      [
        { type: "map", url: "https://www.google.com/maps/search/blinds" },
        {
          type: "local_pack",
          rank_absolute: 2,
          title: "Store A",
          url: "https://a.example/",
          phone: "111",
          rating: { value: 4.5, votes_count: 10 },
          address: "Edmonton",
          gps_coordinates: { latitude: 53.55, longitude: -113.49 },
        },
        {
          type: "local_pack",
          title: "Store B",
          url: "https://b.example/",
          phone: "222",
          rating: { value: 4.2, votes_count: 5 },
          address: "Edmonton",
          gps_coordinates: { latitude: 53.54, longitude: -113.5 },
        },
        { type: "organic", title: "Organic", url: "https://x.com/", domain: "x.com" },
      ],
      "shutterspot.com",
    );
    const packs = items.filter((i) => i.type === "local_pack");
    expect(packs).toHaveLength(1);
    expect(packs[0]?.localItems).toHaveLength(2);
    expect(packs[0]?.localItems[0]?.title).toBe("Store A");
    expect(packs[0]?.rankAbsolute).toBe(2);
    expect(packs[0]?.mapUrl).toBe("https://www.google.com/maps/search/blinds");
  });

  it("uses markdown and nested items for AI overview body", () => {
    const items = normalizeSerpItems(
      [
        {
          type: "ai_overview",
          items: [{ text: "First paragraph." }, { title: "Second block" }],
        },
      ],
      "shutterspot.com",
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.type).toBe("ai_overview");
    expect(items[0]?.snippet).toContain("First paragraph");
    expect(items[0]?.snippet).toContain("Second block");
  });

  it("maps AI overview references into sitelinks", () => {
    const items = normalizeSerpItems(
      [
        {
          type: "ai_overview",
          markdown: "**Coastal Smart Blinds** installs [[1]]",
          references: [
            {
              type: "ai_overview_reference",
              source: "Coastal",
              url: "https://coastal.example/blinds",
              title: "Blinds",
            },
            {
              type: "ai_overview_reference",
              source: "Carroll",
              url: "https://carroll.example/",
            },
          ],
        },
      ],
      "shutterspot.com",
    );
    expect(items[0]?.sitelinks).toHaveLength(2);
    expect(items[0]?.sitelinks[0]?.url).toBe("https://coastal.example/blinds");
    expect(items[0]?.snippet).toContain("Coastal Smart Blinds");
  });

  it("enriches organic local_pack with Maps lat/lng by title", () => {
    const mapsRaw = {
      tasks: [
        {
          result: [
            {
              items: [
                {
                  title: "Coastal Smart Blinds",
                  url: "https://coastal.example/",
                  gps_coordinates: { latitude: 38.6, longitude: -121.4 },
                  main_image: "https://img.example/coastal.jpg",
                },
              ],
            },
          ],
        },
      ],
    };
    const items = normalizeSerpItems(
      [
        {
          type: "local_pack",
          title: "Coastal Smart Blinds",
          url: "https://coastal.example/",
          phone: "+1 555",
        },
      ],
      "coastal.example",
      mapsRaw,
    );
    const place = items.find((i) => i.type === "local_pack")?.localItems[0];
    expect(place?.latitude).toBe(38.6);
    expect(place?.longitude).toBe(-121.4);
    expect(place?.thumbnail).toBe("https://img.example/coastal.jpg");
    expect(place?.phone).toBe("+1 555");
  });

  it("merges mapsRaw places into local_pack", () => {
    const mapsRaw = {
      tasks: [
        {
          result: [
            {
              items: [
                {
                  title: "Map Place",
                  url: "https://map.example.com/",
                  gps_coordinates: { latitude: 38.5, longitude: -121.4 },
                  rating: { value: 4.2, votes_count: 10 },
                },
              ],
            },
          ],
        },
      ],
    };
    const places = normalizeMapsRawPlaces(mapsRaw, "shutterspot.com");
    expect(places).toHaveLength(1);
    expect(places[0]?.title).toBe("Map Place");

    const items = normalizeSerpItems(
      [{ type: "organic", title: "Only organic", url: "https://x.com/", domain: "x.com" }],
      "shutterspot.com",
      mapsRaw,
    );
    expect(items.some((i) => i.type === "local_pack")).toBe(true);
    expect(items.find((i) => i.type === "local_pack")?.localItems[0]?.title).toBe("Map Place");
  });

  it("merges Maps thumbs onto pack rows when titles differ by punctuation", () => {
    const mapsRaw = {
      tasks: [
        {
          result: [
            {
              items: [
                {
                  title: "BUDGET BLINDS EDMONTON AND ST ALBERT",
                  url: "https://maps.google.com/?cid=1",
                  main_image: "https://img.example/budget.jpg",
                  gps_coordinates: { latitude: 53.5, longitude: -113.5 },
                },
                {
                  title: "Blind Magic",
                  url: "https://maps.google.com/?cid=2",
                  main_image: "https://img.example/blind-magic.jpg",
                },
              ],
            },
          ],
        },
      ],
    };
    const items = normalizeSerpItems(
      [
        {
          type: "local_pack",
          items: [
            {
              title: "BUDGET BLINDS EDMONTON & ST. ALBERT",
              url: "https://budget.example/",
              rating: { value: 4.7, votes_count: 322 },
            },
            {
              title: "Blind Magic Window Coverings",
              url: "https://blindmagic.com/",
              rating: { value: 4.9, votes_count: 538 },
            },
          ],
        },
      ],
      "blindmagic.com",
      mapsRaw,
    );
    const pack = items.find((i) => i.type === "local_pack")?.localItems ?? [];
    expect(pack[0]?.thumbnail).toBe("https://img.example/budget.jpg");
    expect(pack[1]?.thumbnail).toBe("https://img.example/blind-magic.jpg");
    expect(pack[0]?.latitude).toBe(53.5);
  });
});
