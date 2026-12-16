/** Newest desktop Google light SERP tokens (live google.com Dec 2026). */
export const GSERP = {
  bg: "#ffffff",
  surface: "#ffffff",
  pill: "#f1f3f4",
  pillHover: "#e8eaed",
  link: "#1a0dab",
  text: "#202124",
  muted: "#4d5156",
  dim: "#70757a",
  hairline: "#dadce0",
  star: "#fbbc04",
  pin: "#ea4335",
  client: "#84bd00",
  sale: "#188038",
  mapBg: "#e8eaed",
  /** Exact Google desktop stack (not Pulse Lato / Segoe). */
  font: 'Arial, Helvetica, "Helvetica Neue", sans-serif',
  /** Google body size — SERP replica intentionally below Pulse 1rem floor. */
  fontSize: "14px",
  titleSize: "20px",
} as const;

/** Hide scrollbars on the SERP pane (Google-like). */
export const GSERP_SCROLL_CLASS =
  "pc-serp-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden bg-white [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden";

/** Main organic / sponsored column width on desktop Google. */
export const GSERP_MAIN_MAX = "max-w-[652px]";
