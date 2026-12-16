import type { NormalizedSerpItem, SerpShoppingProduct } from "@/components/position-check/position-check-types";
import { GoogleStars } from "@/components/position-check/serp/GoogleStars";
import { SafeImg } from "@/components/position-check/serp/SafeImg";
import { GSERP } from "@/components/position-check/serp/google-serp-theme";

function collectProducts(items: NormalizedSerpItem[]): SerpShoppingProduct[] {
  return items.flatMap((i) =>
    i.shoppingProducts.length > 0
      ? i.shoppingProducts
      : i.title
        ? [
            {
              title: i.title,
              url: i.url,
              price: i.price,
              priceWas: i.priceWas,
              merchant: i.merchant || i.domain,
              rating: i.rating,
              votes: i.votes,
              thumbnail: i.thumbnails[0] || "",
            },
          ]
        : [],
  );
}

function ProductCard({ p }: { p: SerpShoppingProduct }) {
  return (
    <a href={p.url || undefined} target="_blank" rel="noopener noreferrer" className="block min-w-0">
      <SafeImg src={p.thumbnail} className="mb-2 h-28 w-full rounded-lg object-cover" />
      <div className="line-clamp-2 hover:underline" style={{ color: GSERP.link }}>
        {p.title}
      </div>
      {p.price ? (
        <div className="mt-0.5 flex flex-wrap items-baseline gap-2">
          <span className="font-semibold" style={{ color: GSERP.text }}>
            {p.price}
          </span>
          {p.priceWas ? (
            <span className="line-through" style={{ color: GSERP.dim }}>
              {p.priceWas}
            </span>
          ) : null}
        </div>
      ) : null}
      {p.merchant ? (
        <div className="truncate" style={{ color: GSERP.dim }}>
          {p.merchant}
        </div>
      ) : null}
      <GoogleStars rating={p.rating} votes={p.votes} />
    </a>
  );
}

/** Main-column Popular products strip (DFS shopping only). */
export function GooglePopularProducts({ items }: { items: NormalizedSerpItem[] }) {
  const products = collectProducts(items);
  if (products.length === 0) return null;
  return (
    <section
      className="mx-auto max-w-[960px] px-6 py-3"
      style={{ fontFamily: GSERP.font, fontSize: GSERP.fontSize }}
    >
      <h2 className="mb-3 font-normal" style={{ color: GSERP.text, fontSize: "1.15rem" }}>
        Popular products
      </h2>
      <div className="flex gap-4 overflow-x-auto pb-1">
        {products.slice(0, 8).map((p, i) => (
          <div key={`${p.title}-${i}`} className="w-40 shrink-0">
            <ProductCard p={p} />
          </div>
        ))}
      </div>
    </section>
  );
}

export function GoogleSponsoredProductsRail({ items }: { items: NormalizedSerpItem[] }) {
  const products = collectProducts(items);
  if (products.length === 0) return null;

  return (
    <aside
      className="hidden w-[17rem] shrink-0 xl:block"
      style={{ fontFamily: GSERP.font, fontSize: GSERP.fontSize }}
      aria-label="Sponsored Products"
    >
      <div
        className="sticky top-2 rounded-xl border bg-white p-3"
        style={{ borderColor: GSERP.hairline }}
      >
        <h2 className="mb-3 font-medium" style={{ color: GSERP.text }}>
          Sponsored products
        </h2>
        <div className="grid grid-cols-1 gap-3">
          {products.slice(0, 6).map((p, i) => (
            <ProductCard key={`${p.title}-${i}`} p={p} />
          ))}
        </div>
        <div
          className="mt-3 flex h-9 items-center justify-center rounded-full"
          style={{ backgroundColor: GSERP.pill, color: GSERP.text }}
        >
          More on Google
        </div>
      </div>
    </aside>
  );
}
