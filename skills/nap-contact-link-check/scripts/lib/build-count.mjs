/** Build issue count from site content + NAP JSON. */

import { scanPosts } from "./scan-contact-links.mjs";

const SKIP_TYPES = new Set([
  "attachment",
  "revision",
  "nav_menu_item",
  "custom_css",
  "customize_changeset",
  "oembed_cache",
  "user_request",
  "wp_block",
  "wp_template",
  "wp_template_part",
  "wp_global_styles",
  "wp_navigation",
  "wp_font_family",
  "wp_font_face",
  "elementor_library",
  "e-floating-buttons",
  "e-landing-page",
]);

/**
 * @param {{ siteId?: string, posts?: unknown[], pages?: unknown[], items?: unknown[] }} postsPayload
 * @param {unknown} nap
 */
export function buildCount(postsPayload, nap) {
  const raw = Array.isArray(postsPayload?.posts)
    ? postsPayload.posts
    : Array.isArray(postsPayload?.pages)
      ? postsPayload.pages
      : Array.isArray(postsPayload?.items)
        ? postsPayload.items
        : Array.isArray(postsPayload)
          ? postsPayload
          : [];

  const posts = raw.filter((post) => {
    if (!post || typeof post !== "object") return false;
    const status = String(post.status ?? "publish");
    const type = String(post.type ?? post.post_type ?? "post");
    if (status !== "publish") return false;
    if (SKIP_TYPES.has(type)) return false;
    return true;
  });

  const scanned = scanPosts(posts, nap);
  const issueCount = scanned.issueCount;
  return {
    siteId: String(postsPayload?.siteId ?? nap?.siteId ?? ""),
    postCount: posts.length,
    issueCount,
    postsWithIssues: scanned.fixes.length,
    profilePhoneCount: scanned.profilePhoneCount,
    profileEmailCount: scanned.profileEmailCount,
    goalMet: issueCount === 0,
    gap: issueCount,
    fixes: scanned.fixes,
  };
}
