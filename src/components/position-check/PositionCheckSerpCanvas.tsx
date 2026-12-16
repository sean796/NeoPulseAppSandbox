import { forwardRef, useEffect, useMemo, useState } from "react";
import type {
  NormalizedSerpItem,
  PositionCheckSummary,
} from "@/components/position-check/position-check-types";
import { PositionCheckSplashOverlay } from "@/components/position-check/PositionCheckSplashOverlay";
import { GoogleAiOverviewBlock } from "@/components/position-check/serp/GoogleAiOverviewBlock";
import {
  GOOGLE_ORGANIC_PAGE_SIZE,
  GoogleOrganicRow,
  GoogleSerpPagination,
} from "@/components/position-check/serp/GoogleOrganicRow";
import { GooglePaaBlock } from "@/components/position-check/serp/GooglePaaBlock";
import { GooglePlacesBlock } from "@/components/position-check/serp/GooglePlacesBlock";
import { GoogleSerpChrome } from "@/components/position-check/serp/GoogleSerpChrome";
import { GSERP, GSERP_SCROLL_CLASS } from "@/components/position-check/serp/google-serp-theme";
import { capOrganicByDomain } from "@/lib/position-check/organic-domain-cap";

export type PositionCheckSerpCanvasProps = {
  keyword: string;
  locationLabel: string;
  items: NormalizedSerpItem[];
  summary: PositionCheckSummary | null;
  busy: boolean;
  error: string | null;
};

export const PositionCheckSerpCanvas = forwardRef<HTMLDivElement, PositionCheckSerpCanvasProps>(
  function PositionCheckSerpCanvas(
    { keyword, locationLabel, items, summary, busy, error },
    ref,
  ) {
    const placesPack = useMemo(
      () => items.find((i) => i.type === "local_pack" && i.localItems.length > 0) ?? null,
      [items],
    );
    const ai = useMemo(() => items.find((i) => i.type === "ai_overview") ?? null, [items]);
    const paa = useMemo(() => items.find((i) => i.type === "people_also_ask") ?? null, [items]);
    /**
     * Unique like Google: one card per site (Yelp once, YellowPages once).
     * No count ceiling — keep every unique site DFS returned; paginate at 10.
     */
    const organic = useMemo(() => {
      const rows = items
        .filter((i) => {
          if (i.type !== "organic" && i.type !== "featured_snippet") return false;
          const title = (i.title ?? "").trim();
          const url = (i.url ?? "").trim();
          return Boolean(title) && /^https?:\/\//i.test(url);
        })
        .slice()
        .sort((a, b) => {
          const ar = a.rankGroup ?? a.rankAbsolute ?? Number.POSITIVE_INFINITY;
          const br = b.rankGroup ?? b.rankAbsolute ?? Number.POSITIVE_INFINITY;
          return ar - br;
        });
      return capOrganicByDomain(rows);
    }, [items]);
    const related = useMemo(() => {
      const row = items.find((i) => i.type === "related_searches");
      return row?.relatedQueries ?? [];
    }, [items]);
    const refineChips = related.slice(0, 8);

    const [organicPage, setOrganicPage] = useState(1);
    const organicPageCount = Math.max(1, Math.ceil(organic.length / GOOGLE_ORGANIC_PAGE_SIZE));
    useEffect(() => {
      setOrganicPage(1);
    }, [keyword, organic.length]);
    const pageOrganic = useMemo(() => {
      const start = (organicPage - 1) * GOOGLE_ORGANIC_PAGE_SIZE;
      return organic.slice(start, start + GOOGLE_ORGANIC_PAGE_SIZE);
    }, [organic, organicPage]);

    const showResults = items.length > 0;

    return (
      <div
        className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
        style={{
          backgroundColor: GSERP.bg,
          color: GSERP.text,
          fontFamily: GSERP.font,
          fontSize: GSERP.fontSize,
        }}
      >
        <div className={GSERP_SCROLL_CLASS}>
          <div
            ref={ref}
            data-position-check-serp-canvas
            className="min-h-full min-w-0 overflow-x-hidden bg-white pb-12"
            style={{ fontFamily: GSERP.font, fontSize: GSERP.fontSize }}
          >
            <GoogleSerpChrome
              keyword={keyword}
              locationLabel={locationLabel}
              refineChips={showResults ? refineChips : []}
            />

            {error && !busy ? (
              <div
                className="px-6 py-3 pl-[4.75rem] lg:pl-[5.5rem]"
                style={{ color: "#d93025" }}
                role="alert"
              >
                {error}
              </div>
            ) : null}

            {showResults ? (
              <div className="min-w-0 overflow-x-hidden pl-[4.75rem] pr-4 pt-2 lg:pl-[5.5rem] lg:pr-8">
                {/* Places spans wider than organic (Google desktop). */}
                <div className="min-w-0 max-w-[1040px]">
                  <GooglePlacesBlock pack={placesPack} checkUrl={summary?.checkUrl ?? ""} />
                </div>
                <div className="min-w-0 max-w-[652px]">
                  {/* Live Google: AI → blue links, then PAA. PAA-before-organics hid the whole organic list under the fold. */}
                  <GoogleAiOverviewBlock item={ai} />
                  {pageOrganic.map((item) => (
                    <GoogleOrganicRow key={item.id} item={item} />
                  ))}
                  <GooglePaaBlock item={paa} />
                  {organic.length > 0 ? (
                    <GoogleSerpPagination
                      page={organicPage}
                      pageCount={organicPageCount}
                      onPageChange={setOrganicPage}
                    />
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </div>
        <PositionCheckSplashOverlay visible={busy} />
      </div>
    );
  },
);
