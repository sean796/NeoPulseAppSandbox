/** Apply contact-link fixes to post HTML using NAP profile. */

import { buildNapProfile, fixContactLinks } from "./scan-contact-links.mjs";

/**
 * @param {string} html
 * @param {unknown} nap
 */
export function applyContactLinks(html, nap) {
  const profile = buildNapProfile(nap);
  return fixContactLinks(html, profile);
}

/**
 * @param {Array<{ id?: number, postId?: number, url?: string, title?: string, content?: string, post_content?: string }>} posts
 * @param {unknown} nap
 */
export function applyContactLinksToPosts(posts, nap) {
  const profile = buildNapProfile(nap);
  const updated = [];
  for (const post of posts) {
    if (!post || typeof post !== "object") continue;
    const content = String(post.content ?? post.post_content ?? "");
    if (!content) continue;
    const { html, issues } = fixContactLinks(content, profile);
    if (issues.length === 0 || html === content) continue;
    updated.push({
      postId: Number(post.id ?? post.postId ?? 0),
      url: String(post.url ?? ""),
      title: String(post.title ?? ""),
      content: html,
      issues,
    });
  }
  return updated;
}
