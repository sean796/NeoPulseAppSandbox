import type { NormalizedSerpItem } from "@/components/position-check/position-check-types";
import { GoogleStars } from "@/components/position-check/serp/GoogleStars";
import { SafeImg } from "@/components/position-check/serp/SafeImg";
import { SerpSiteIcon } from "@/components/position-check/serp/SerpSiteIcon";
import { GSERP, GSERP_MAIN_MAX } from "@/components/position-check/serp/google-serp-theme";
import { cn } from "@/lib/utils";
import { MapPin } from "lucide-react";

export function GoogleOrganicRow({ item }: { item: NormalizedSerpItem }) {
  const siteLabel = item.websiteName || item.domain || item.url;
  const thumb = item.thumbnails[0] || "";
  return (
    <article
      className={cn("w-full px-0 py-3", GSERP_MAIN_MAX)}
      style={{
        fontFamily: GSERP.font,
        fontSize: GSERP.fontSize,
      }}
    >
      <div className="flex gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <SerpSiteIcon favicon={item.favicon} domain={item.domain} label={siteLabel} />
            <div className="min-w-0">
              <div className="truncate" style={{ color: GSERP.text }}>
                {siteLabel}
              </div>
              {item.breadcrumb || item.url ? (
                <div className="truncate" style={{ color: GSERP.dim }}>
                  {item.breadcrumb || item.url}
                </div>
              ) : null}
            </div>
          </div>
          <a
            href={item.url || undefined}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 block leading-snug hover:underline"
            style={{ color: GSERP.link, fontSize: GSERP.titleSize }}
          >
            {item.title || item.url}
          </a>
          {item.snippet ? (
            <p className="mt-1 leading-snug" style={{ color: GSERP.muted }}>
              {item.snippet}
            </p>
          ) : null}
          {(item.rating != null || item.openStatus || item.address) && (
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <GoogleStars rating={item.rating} votes={item.votes} />
              {item.address ? (
                <span className="inline-flex items-center gap-1" style={{ color: GSERP.dim }}>
                  <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  {item.address}
                </span>
              ) : null}
              {item.openStatus ? (
                <span style={{ color: GSERP.dim }}>{item.openStatus}</span>
              ) : null}
            </div>
          )}
          {item.sitelinks.length > 0 ? (
            <ul className="mt-2 grid gap-1 sm:grid-cols-2">
              {item.sitelinks.map((link) => (
                <li key={`${link.url}-${link.title}`}>
                  <a
                    href={link.url || undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:underline"
                    style={{ color: GSERP.link }}
                  >
                    {link.title || link.url}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {thumb ? (
          <SafeImg src={thumb} className="h-24 w-24 shrink-0 rounded-full object-cover" />
        ) : null}
      </div>
    </article>
  );
}

/** Google desktop organic page size. */
export const GOOGLE_ORGANIC_PAGE_SIZE = 10;

/** Classic Google “Gooooogle” pagination under organic results (always after the list). */
export function GoogleSerpPagination({
  page,
  pageCount,
  onPageChange,
}: {
  page: number;
  pageCount: number;
  onPageChange: (page: number) => void;
}) {
  if (pageCount < 1) return null;
  const pages = Array.from({ length: Math.min(Math.max(pageCount, 1), 10) }, (_, i) => i + 1);
  const oCount = Math.max(1, page);
  const gCount = Math.max(1, 6 - Math.min(page - 1, 5));

  return (
    <nav
      className={cn("w-full px-0 pb-2 pt-8", GSERP_MAIN_MAX)}
      style={{ fontFamily: GSERP.font }}
      aria-label="Page navigation"
    >
      <div className="flex flex-col items-center gap-3">
        <div
          className="flex items-end justify-center gap-0 select-none"
          aria-hidden
          style={{ fontSize: "28px", lineHeight: 1, fontWeight: 400 }}
        >
          <span style={{ color: "#4285f4" }}>G</span>
          {Array.from({ length: oCount }).map((_, i) => (
            <span key={`o-${i}`} style={{ color: "#ea4335" }}>
              o
            </span>
          ))}
          {Array.from({ length: gCount }).map((_, i) => (
            <span key={`g-${i}`} style={{ color: "#fbbc04" }}>
              o
            </span>
          ))}
          <span style={{ color: "#4285f4" }}>g</span>
          <span style={{ color: "#34a853" }}>l</span>
          <span style={{ color: "#ea4335" }}>e</span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-1">
          {pages.map((n) => {
            const active = n === page;
            return (
              <button
                key={n}
                type="button"
                className="flex h-9 min-w-[2rem] items-center justify-center px-2 outline-none"
                style={{
                  color: active ? "#202124" : "#1a0dab",
                  fontWeight: active ? 400 : 400,
                  fontSize: "14px",
                  borderBottom: active ? "3px solid #4285f4" : "3px solid transparent",
                  background: "transparent",
                  cursor: active ? "default" : "pointer",
                }}
                disabled={active}
                onClick={() => onPageChange(n)}
              >
                {n}
              </button>
            );
          })}
          {page < pageCount ? (
            <button
              type="button"
              className="ml-2 flex h-9 items-center gap-1 px-2 outline-none"
              style={{
                color: "#1a0dab",
                fontSize: "14px",
                background: "transparent",
                cursor: "pointer",
                border: "none",
              }}
              onClick={() => onPageChange(page + 1)}
            >
              Next
              <span aria-hidden>›</span>
            </button>
          ) : null}
        </div>
      </div>
    </nav>
  );
}
