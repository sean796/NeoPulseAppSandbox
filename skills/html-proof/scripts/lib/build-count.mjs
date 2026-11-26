/**
 * Build page counts from inventory JSON (published posts/pages/CPTs).
 *
 * @param {object} inventory
 * @returns {{ pageCount: number, postCount: number, otherCount: number, goalMet: boolean, pages: object[] }}
 */
export function buildCountResult(inventory) {
  const pages = Array.isArray(inventory?.pages)
    ? inventory.pages
    : Array.isArray(inventory?.posts)
      ? inventory.posts
      : Array.isArray(inventory?.items)
        ? inventory.items
        : [];
  let postCount = 0;
  let otherCount = 0;
  for (const page of pages) {
    if (!page || typeof page !== "object") continue;
    const type = String(page.type ?? page.postType ?? "");
    if (type === "post" || type === "posts") postCount += 1;
    else otherCount += 1;
  }
  const pageCount = postCount + otherCount;
  return {
    pageCount,
    postCount,
    otherCount,
    goalMet: pageCount === 0,
    pages: pages.map((page) => ({
      id: Number(page.id) || 0,
      url: String(page.url ?? page.link ?? ""),
      title: String(page.title ?? ""),
      status: String(page.status ?? ""),
      type: String(page.type ?? page.postType ?? ""),
    })),
  };
}
