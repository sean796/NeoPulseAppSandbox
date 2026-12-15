/** Unique Opt Studio wand splash graphics (one kind per AI toolbar action). */
export type OptWandSplashKind =
  | "h2"
  | "h3"
  | "copy"
  | "both"
  | "links"
  | "image"
  | "video"
  | "nap"
  | "wikipedia"
  | "local-image"
  | "publish"
  | "generic";

export type StudioPassageStatus = {
  label: string;
  current: number;
  total: number;
  visual?: OptWandSplashKind;
};

/** Map rewrite / media mode keys to splash art. */
export function optWandSplashKindFromMode(
  mode: string,
): OptWandSplashKind {
  switch (mode) {
    case "header":
    case "h2":
      return "h2";
    case "h3":
      return "h3";
    case "copy":
      return "copy";
    case "both":
      return "both";
    case "links":
      return "links";
    case "photo":
    case "image":
      return "image";
    case "video":
      return "video";
    case "nap":
      return "nap";
    case "wikipedia":
      return "wikipedia";
    case "local-image":
      return "local-image";
    case "publish":
    case "upload":
      return "publish";
    default:
      return "generic";
  }
}

/** Fallback when only a status label is available (e.g. "Links: …"). */
export function optWandSplashKindFromLabel(label: string): OptWandSplashKind {
  const head = label.trim().split(":")[0]?.trim().toLowerCase() ?? "";
  if (head === "h2" || head.startsWith("h2 ")) return "h2";
  if (head === "h3" || head.startsWith("h3 ")) return "h3";
  if (head === "copy") return "copy";
  if (head === "both" || head === "section") return "both";
  if (head === "links") return "links";
  if (head === "image") return "image";
  if (head === "video") return "video";
  if (head === "nap" || head === "nap audit") return "nap";
  if (head.startsWith("wikipedia")) return "wikipedia";
  if (head.startsWith("local image")) return "local-image";
  if (
    head === "publish" ||
    head.startsWith("publishing") ||
    head.startsWith("uploading")
  ) {
    return "publish";
  }
  return "generic";
}
