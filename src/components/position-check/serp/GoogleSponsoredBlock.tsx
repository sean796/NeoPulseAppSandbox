import { useState } from "react";
import { ChevronRight } from "lucide-react";
import type { NormalizedSerpItem, SerpShoppingProduct } from "@/components/position-check/position-check-types";
import { GoogleStars } from "@/components/position-check/serp/GoogleStars";
import { SafeImg } from "@/components/position-check/serp/SafeImg";
import { SerpSiteIcon } from "@/components/position-check/serp/SerpSiteIcon";
import { GSERP, GSERP_MAIN_MAX } from "@/components/position-check/serp/google-serp-theme";
import { cn } from "@/lib/utils";

function AdAction({ label }: { label: string }) {
  return (
    <span
      className="inline-flex h-8 items-center rounded-full border px-3 text-base"
      style={{ borderColor: GSERP.hairline, color: GSERP.link, backgroundColor: GSERP.bg }}
    >
      {label}
    </span>
  );
}

function isLocalStyleAd(item: NormalizedSerpItem): boolean {
  return Boolean(item.address || item.phone || item.openStatus || item.rating != null);
}

function PaidCard({ item }: { item: NormalizedSerpItem }) {
  const local = isLocalStyleAd(item);
  return (
    <article className="py-3">
      <div className="flex gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <SerpSiteIcon
              favicon={item.favicon}
              domain={item.domain}
              label={item.websiteName || item.domain || "Sponsored"}
            />
            <div className="min-w-0 text-base" style={{ color: GSERP.dim }}>
              {item.websiteName || item.domain || "Sponsored"}
            </div>
          </div>
          <a
            href={item.url || undefined}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-0.5 block leading-snug hover:underline"
            style={{ color: GSERP.link, fontSize: GSERP.titleSize }}
          >
            {item.title || item.url}
          </a>
          {local ? (
            <div
              className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-base"
              style={{ color: GSERP.muted }}
            >
              <GoogleStars rating={item.rating} votes={item.votes} />
              {item.address ? <span>{item.address}</span> : null}
              {item.openStatus ? <span>· {item.openStatus}</span> : null}
            </div>
          ) : null}
          {item.snippet ? (
            <p className="mt-1 text-base leading-snug" style={{ color: GSERP.muted }}>
              {item.snippet}
            </p>
          ) : null}
          {local ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {item.url ? <AdAction label="Website" /> : null}
              {item.address ? <AdAction label="Directions" /> : null}
              {item.phone ? <AdAction label="Call us" /> : null}
            </div>
          ) : null}
          {item.sitelinks.length > 0 && !local ? (
            <ul className="mt-2 grid gap-1 sm:grid-cols-2">
              {item.sitelinks.map((link) => (
                <li key={`${link.url}-${link.title}`}>
                  <a
                    href={link.url || undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-base hover:underline"
                    style={{ color: GSERP.link }}
                  >
                    {link.title || link.url}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
          {item.adExtensions.length > 0 ? (
            <ul className="mt-2">
              {item.adExtensions.map((ext) => (
                <li
                  key={`${ext.title}-${ext.url}`}
                  className="flex items-center justify-between border-t py-2 text-base"
                  style={{ borderColor: GSERP.hairline, color: GSERP.link }}
                >
                  <span className="truncate">{ext.title}</span>
                  <ChevronRight className="h-4 w-4 shrink-0" style={{ color: GSERP.dim }} />
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {item.thumbnails.length > 0 ? (
          <div className="flex shrink-0 gap-1">
            {item.thumbnails.slice(0, 2).map((src) => (
              <SafeImg
                key={src}
                src={src}
                className="h-20 w-20 rounded object-cover"
              />
            ))}
          </div>
        ) : null}
      </div>
    </article>
  );
}

function FeaturedStoreCard({
  merchant,
  products,
}: {
  merchant: string;
  products: SerpShoppingProduct[];
}) {
  const thumbs = products.slice(0, 2);
  return (
    <article
      className="min-w-[14rem] max-w-[16rem] shrink-0 rounded-xl border p-3"
      style={{ borderColor: GSERP.hairline, backgroundColor: GSERP.bg }}
    >
      <div className="mb-2 truncate text-base font-medium" style={{ color: GSERP.text }}>
        {merchant}
      </div>
      <div className="flex gap-2">
        {thumbs.map((p, i) => (
          <a
            key={`${p.title}-${i}`}
            href={p.url || undefined}
            target="_blank"
            rel="noopener noreferrer"
            className="min-w-0 flex-1"
          >
            <SafeImg src={p.thumbnail} className="mb-1 h-16 w-full rounded object-cover" />
            {p.price ? (
              <div className="text-base font-semibold" style={{ color: GSERP.text }}>
                {p.price}
              </div>
            ) : null}
            <div className="line-clamp-2 text-base" style={{ color: GSERP.muted }}>
              {p.title}
            </div>
          </a>
        ))}
      </div>
    </article>
  );
}

export function GoogleFeaturedStores({ items }: { items: NormalizedSerpItem[] }) {
  const groups = new Map<string, SerpShoppingProduct[]>();
  for (const item of items) {
    const products =
      item.shoppingProducts.length > 0
        ? item.shoppingProducts
        : item.title
          ? [
              {
                title: item.title,
                url: item.url,
                price: item.price,
                priceWas: item.priceWas,
                merchant: item.merchant || item.domain,
                rating: item.rating,
                votes: item.votes,
                thumbnail: item.thumbnails[0] || "",
              },
            ]
          : [];
    for (const p of products) {
      const key = (p.merchant || "Store").trim();
      if (!key) continue;
      const list = groups.get(key) ?? [];
      list.push(p);
      groups.set(key, list);
    }
  }
  const stores = [...groups.entries()]
    .filter(([, products]) => products.length >= 2)
    .slice(0, 6);
  if (stores.length === 0) return null;

  return (
    <section className="mx-auto max-w-[960px] px-6 py-3" style={{ fontFamily: GSERP.font }}>
      <h2 className="mb-2 text-base font-normal" style={{ color: GSERP.text }}>
        Featured stores
      </h2>
      <div className="flex gap-3 overflow-x-auto pb-1">
        {stores.map(([merchant, products]) => (
          <FeaturedStoreCard key={merchant} merchant={merchant} products={products} />
        ))}
      </div>
    </section>
  );
}

export function GoogleSponsoredBlock({ items }: { items: NormalizedSerpItem[] }) {
  const [hidden, setHidden] = useState(false);
  if (items.length === 0) return null;
  return (
    <section
      className={cn("w-full px-0", GSERP_MAIN_MAX)}
      style={{ fontFamily: GSERP.font, fontSize: GSERP.fontSize }}
    >
      <h2
        className="sticky top-0 z-[1] mb-1 bg-white py-2 font-normal"
        style={{ color: GSERP.text }}
      >
        Sponsored results
      </h2>
      {!hidden ? (
        <div>
          {items.map((item) => (
            <PaidCard key={item.id} item={item} />
          ))}
        </div>
      ) : null}
      <button
        type="button"
        className="mb-3 mt-1 flex h-10 w-full items-center justify-center gap-1 rounded-full"
        style={{ backgroundColor: GSERP.pill, color: GSERP.text }}
        onClick={() => setHidden((v) => !v)}
      >
        {hidden ? "Show sponsored results" : "Hide sponsored results"}
        <ChevronRight
          className="h-4 w-4 shrink-0 transition-transform"
          style={{ transform: hidden ? "rotate(90deg)" : "rotate(-90deg)" }}
          aria-hidden
        />
      </button>
    </section>
  );
}
