import { useEffect, useMemo, type ReactNode } from "react";
import { MoreVertical, User } from "lucide-react";
import L from "leaflet";
import { MapContainer, Marker, TileLayer, ZoomControl, useMap } from "react-leaflet";
import type { NormalizedSerpItem, SerpLocalPlace } from "@/components/position-check/position-check-types";
import { SafeImg } from "@/components/position-check/serp/SafeImg";
import { GSERP } from "@/components/position-check/serp/google-serp-theme";
import "leaflet/dist/leaflet.css";

function numberedPinIcon(index: number): L.DivIcon {
  return L.divIcon({
    className: "pc-google-pin",
    html: `<div style="background:transparent;border:0;width:24px;height:32px;"><svg width="24" height="32" viewBox="0 0 24 32" xmlns="http://www.w3.org/2000/svg"><path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 20 12 20S24 21 24 12C24 5.4 18.6 0 12 0z" fill="${GSERP.pin}"/><circle cx="12" cy="12" r="5.5" fill="#fff"/><text x="12" y="15.5" text-anchor="middle" fill="${GSERP.pin}" font-family="Arial,sans-serif" font-size="9" font-weight="700">${index + 1}</text></svg></div>`,
    iconSize: [24, 32],
    iconAnchor: [12, 32],
  });
}

/** Leaflet often mounts before CSS grid finishes; force full container paint. */
function InvalidateMapSize() {
  const map = useMap();
  useEffect(() => {
    const el = map.getContainer();
    const run = () => {
      map.invalidateSize({ animate: false });
    };
    run();
    const t1 = window.setTimeout(run, 50);
    const t2 = window.setTimeout(run, 200);
    const ro = new ResizeObserver(() => run());
    ro.observe(el.parentElement ?? el);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      ro.disconnect();
    };
  }, [map]);
  return null;
}

function FitMapBounds({ places }: { places: SerpLocalPlace[] }) {
  const map = useMap();
  const key = places.map((p) => `${p.latitude},${p.longitude}`).join("|");
  useEffect(() => {
    map.invalidateSize({ animate: false });
    const coords = places
      .filter((p) => p.latitude != null && p.longitude != null)
      .map((p) => [p.latitude as number, p.longitude as number] as [number, number]);
    if (coords.length === 0) return;
    if (coords.length === 1) {
      map.setView(coords[0], 13);
      return;
    }
    map.fitBounds(L.latLngBounds(coords), { padding: [40, 40], maxZoom: 14 });
  }, [map, key, places]);
  return null;
}

function PlacesMap({
  places,
  mapUrl,
  checkUrl,
}: {
  places: SerpLocalPlace[];
  mapUrl: string;
  checkUrl: string;
}) {
  const withCoords = useMemo(
    () => places.filter((p) => p.latitude != null && p.longitude != null),
    [places],
  );
  const defaultCenter = useMemo((): [number, number] => {
    if (withCoords.length === 0) return [53.5461, -113.4938];
    const lat =
      withCoords.reduce((sum, p) => sum + (p.latitude as number), 0) / withCoords.length;
    const lng =
      withCoords.reduce((sum, p) => sum + (p.longitude as number), 0) / withCoords.length;
    return [lat, lng];
  }, [withCoords]);

  const openMapsHref =
    mapUrl ||
    (withCoords.length > 0
      ? `https://www.google.com/maps/search/?api=1&query=${defaultCenter[0]},${defaultCenter[1]}`
      : checkUrl);

  return (
    <div
      className="relative h-[28rem] w-full overflow-hidden rounded-xl"
      style={{ backgroundColor: GSERP.mapBg }}
    >
      <style>{`
        .pc-google-pin.leaflet-div-icon{background:transparent!important;border:0!important;}
        .pc-places-map.leaflet-container{width:100%!important;height:100%!important;}
      `}</style>
      {withCoords.length > 0 ? (
        <MapContainer
          center={defaultCenter}
          zoom={12}
          className="pc-places-map h-full w-full"
          style={{ width: "100%", height: "100%" }}
          scrollWheelZoom={false}
          attributionControl={false}
          zoomControl={false}
        >
          <TileLayer
            url="https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}"
            maxZoom={20}
            crossOrigin
          />
          <ZoomControl position="bottomright" />
          <InvalidateMapSize />
          <FitMapBounds places={withCoords} />
          {withCoords.map((p, i) => (
            <Marker
              key={`${p.title}-${p.latitude}-${p.longitude}-${i}`}
              position={[p.latitude as number, p.longitude as number]}
              icon={numberedPinIcon(i)}
            />
          ))}
        </MapContainer>
      ) : (
        <div
          className="flex h-full items-center justify-center px-4 text-center"
          style={{ color: GSERP.dim, fontFamily: GSERP.font, fontSize: "13px" }}
        >
          Enable Include Maps in Parameters, then Check again
        </div>
      )}
      {openMapsHref ? (
        <a
          href={openMapsHref}
          target="_blank"
          rel="noopener noreferrer"
          className="absolute right-3 top-3 z-[1000] inline-flex h-9 items-center rounded-full border bg-white px-3 shadow-sm"
          style={{
            borderColor: GSERP.hairline,
            color: GSERP.text,
            fontFamily: GSERP.font,
            fontSize: "13px",
            fontWeight: 500,
          }}
        >
          Open in Maps
        </a>
      ) : null}
      {withCoords.length > 0 ? (
        <div
          className="pointer-events-none absolute bottom-2 left-2 z-[1000]"
          style={{ color: GSERP.dim, fontFamily: GSERP.font, fontSize: "10px" }}
        >
          Map data ©{new Date().getFullYear()} Google
        </div>
      ) : null}
    </div>
  );
}

/** Google Places: rating number · gold stars · (votes) · category */
function PlaceRatingLine({
  rating,
  votes,
  category,
}: {
  rating: number | null;
  votes: number | null;
  category: string;
}) {
  if (rating == null && !category) return null;
  const full = rating != null ? Math.max(0, Math.min(5, Math.round(rating))) : 0;
  return (
    <div
      className="flex flex-wrap items-center gap-x-1"
      style={{ color: "#70757a", fontSize: "13px", lineHeight: "1.35" }}
    >
      {rating != null ? (
        <>
          <span className="tabular-nums" style={{ color: "#70757a" }}>
            {rating.toFixed(1)}
          </span>
          <span style={{ color: "#fbbc04", letterSpacing: "0.5px" }} aria-hidden>
            {"★".repeat(full)}
            <span style={{ color: "#dadce0" }}>{"★".repeat(5 - full)}</span>
          </span>
          {votes != null ? (
            <span className="tabular-nums">({votes.toLocaleString()})</span>
          ) : null}
        </>
      ) : null}
      {category ? (
        <span>
          {rating != null ? "· " : ""}
          {category}
        </span>
      ) : null}
    </div>
  );
}

function OpenStatusLine({ status }: { status: string }) {
  if (!status.trim()) return null;
  const lower = status.toLowerCase();
  const closed = lower.includes("closed");
  const opensSoon = lower.includes("opens soon");
  const openNow = lower.includes("open") && !closed && !opensSoon;

  // Split "Closed · Opens 9:30 a.m." so Closed is red and rest is grey.
  const parts = status.split(/\s*[·•|]\s*/);
  if (parts.length >= 2 && (closed || opensSoon)) {
    const head = parts[0]!;
    const rest = parts.slice(1).join(" · ");
    return (
      <div style={{ fontSize: "13px", lineHeight: "1.35" }}>
        <span style={{ color: closed ? "#d93025" : opensSoon ? "#e37400" : "#188038" }}>
          {head}
        </span>
        <span style={{ color: "#70757a" }}> · {rest}</span>
      </div>
    );
  }

  return (
    <div
      style={{
        fontSize: "13px",
        lineHeight: "1.35",
        color: closed ? "#d93025" : opensSoon ? "#e37400" : openNow ? "#188038" : "#70757a",
      }}
    >
      {status}
    </div>
  );
}

function ReviewSnippet({ text }: { text: string }) {
  const cleaned = text.replace(/^["“]|["”]$/g, "").trim();
  if (!cleaned) return null;
  // Light bold for **word** from DFS / markdown.
  const nodes: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  while ((m = re.exec(cleaned)) != null) {
    if (m.index > last) nodes.push(cleaned.slice(last, m.index));
    nodes.push(
      <strong key={k++} style={{ color: "#3c4043", fontWeight: 700 }}>
        {m[1]}
      </strong>,
    );
    last = m.index + m[0].length;
  }
  if (last < cleaned.length) nodes.push(cleaned.slice(last));

  return (
    <div
      className="mt-1 flex items-start gap-1.5"
      style={{ color: "#4d5156", fontSize: "13px", lineHeight: "1.4" }}
    >
      <span
        className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full"
        style={{ backgroundColor: "#e8f0fe" }}
        aria-hidden
      >
        <User className="h-2.5 w-2.5" style={{ color: "#1a73e8" }} />
      </span>
      <p className="min-w-0 line-clamp-2">“{nodes}”</p>
    </div>
  );
}

function PlaceCard({ place, index }: { place: SerpLocalPlace; index: number }) {
  const metaLine = [place.address, place.phone].filter(Boolean).join(" · ");
  return (
    <article className="flex gap-3 py-2.5" style={{ fontFamily: GSERP.font }}>
      {place.thumbnail ? (
        <SafeImg
          src={place.thumbnail}
          className="h-[56px] w-[56px] shrink-0 rounded-[8px] object-cover"
        />
      ) : (
        <div
          className="flex h-[56px] w-[56px] shrink-0 items-center justify-center rounded-[8px] tabular-nums"
          style={{ backgroundColor: "#f1f3f4", color: "#70757a", fontSize: "13px" }}
        >
          {index + 1}
        </div>
      )}
      <div className="min-w-0 flex-1 leading-snug">
        {place.isSponsored ? (
          <div style={{ color: "#202124", fontSize: "12px", fontWeight: 700, lineHeight: "1.3" }}>
            Sponsored
          </div>
        ) : null}
        <div className="flex items-start justify-between gap-2">
          <a
            href={place.url || undefined}
            target="_blank"
            rel="noopener noreferrer"
            className="block hover:underline"
            style={{
              color: "#202124",
              fontSize: "16px",
              fontWeight: 700,
              lineHeight: "20px",
            }}
          >
            {place.title}
          </a>
          {place.isSponsored ? (
            <MoreVertical className="mt-0.5 h-4 w-4 shrink-0" style={{ color: "#70757a" }} aria-hidden />
          ) : null}
        </div>
        <PlaceRatingLine
          rating={place.rating}
          votes={place.votes}
          category={place.category}
        />
        {metaLine ? (
          <div style={{ color: "#70757a", fontSize: "13px", lineHeight: "18px" }}>
            {metaLine}
          </div>
        ) : null}
        <OpenStatusLine status={place.openStatus} />
        <ReviewSnippet text={place.reviewSnippet} />
      </div>
    </article>
  );
}

function pickTopPlaces(items: SerpLocalPlace[]): SerpLocalPlace[] {
  const withCoords = items.filter((p) => p.latitude != null && p.longitude != null);
  const without = items.filter((p) => p.latitude == null || p.longitude == null);
  return [...withCoords, ...without].slice(0, 4);
}

export function GooglePlacesBlock({
  pack,
  checkUrl,
}: {
  pack: NormalizedSerpItem | null;
  checkUrl: string;
}) {
  if (!pack || pack.localItems.length === 0) return null;
  const places = pickTopPlaces(pack.localItems);
  return (
    <section
      className="w-full py-2"
      style={{ fontFamily: 'Arial, Helvetica, "Helvetica Neue", sans-serif' }}
    >
      <h2
        className="mb-0.5 font-normal"
        style={{
          color: "#202124",
          fontSize: "22px",
          lineHeight: "28px",
          fontFamily: GSERP.font,
        }}
      >
        Places
      </h2>
      <div className="grid min-w-0 gap-6 lg:grid-cols-2">
        <div className="min-w-0">
          {places.map((place, i) => (
            <PlaceCard key={`${place.title}-${place.url}-${i}`} place={place} index={i} />
          ))}
          <div className="flex flex-wrap gap-2 pt-2">
            <span
              className="inline-flex h-9 items-center gap-2 rounded-full px-4"
              style={{ backgroundColor: "#e8f0fe", color: "#202124", fontSize: "13px" }}
            >
              <span style={{ color: "#1a73e8" }} aria-hidden>
                ✦
              </span>
              Let&apos;s confirm it&apos;s in stock
            </span>
            <span
              className="inline-flex h-9 items-center rounded-full px-4"
              style={{ backgroundColor: "#f1f3f4", color: "#202124", fontSize: "13px" }}
            >
              More places ›
            </span>
          </div>
        </div>
        <div className="min-w-0 self-start">
          <PlacesMap places={places} mapUrl={pack.mapUrl || ""} checkUrl={checkUrl} />
        </div>
      </div>
    </section>
  );
}
