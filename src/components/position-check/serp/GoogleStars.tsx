import { GSERP } from "@/components/position-check/serp/google-serp-theme";

export function GoogleStars({
  rating,
  votes,
}: {
  rating: number | null;
  votes: number | null;
}) {
  if (rating == null) return null;
  const full = Math.max(0, Math.min(5, Math.round(rating)));
  return (
    <span
      className="inline-flex items-center gap-1"
      style={{ color: GSERP.muted, fontFamily: GSERP.font, fontSize: GSERP.fontSize }}
    >
      <span style={{ color: GSERP.star }} aria-hidden>
        {"★".repeat(full)}
        {"☆".repeat(5 - full)}
      </span>
      <span className="tabular-nums">{rating.toFixed(1)}</span>
      {votes != null ? (
        <span className="tabular-nums" style={{ color: GSERP.dim }}>
          ({votes.toLocaleString()})
        </span>
      ) : null}
    </span>
  );
}
