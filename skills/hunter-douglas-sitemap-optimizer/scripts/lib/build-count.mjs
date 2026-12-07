/** Count sitemap pages for one site inventory. */

export function buildCount(inventory) {
  const pages = Array.isArray(inventory?.pages) ? inventory.pages : [];
  const region = String(inventory?.region ?? "");
  if (region !== "CA" && region !== "US") {
    throw new Error("inventory.region must be CA or US (from serviceCountry or the default location country)");
  }
  const blogCount = pages.filter((p) => p?.postType === "post").length;
  return {
    siteId: String(inventory?.siteId ?? ""),
    region,
    pageCount: pages.length,
    blogCount,
    serviceAreaCount: pages.length - blogCount,
    goalMet: pages.length === 0,
  };
}
