import { useState } from "react";
import { faviconUrlForHost } from "@/lib/position-check/favicon-url";
import { GSERP } from "@/components/position-check/serp/google-serp-theme";

/** Site favicon with letter fallback when the image is missing or fails. */
export function SerpSiteIcon({
  favicon,
  domain,
  label,
}: {
  favicon: string;
  domain: string;
  label: string;
}) {
  const sources = [favicon.trim(), faviconUrlForHost(domain)].filter(Boolean);
  const unique = [...new Set(sources)];
  const [index, setIndex] = useState(0);
  const src = unique[index] ?? "";

  if (!src) {
    return (
      <span
        className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-bold uppercase"
        style={{ backgroundColor: GSERP.pill, color: GSERP.muted, fontSize: "11px" }}
        aria-hidden
      >
        {(label || "·").slice(0, 1)}
      </span>
    );
  }

  return (
    <img
      src={src}
      alt=""
      className="h-5 w-5 shrink-0 rounded-full object-contain"
      loading="lazy"
      onError={() => setIndex((i) => i + 1)}
    />
  );
}
