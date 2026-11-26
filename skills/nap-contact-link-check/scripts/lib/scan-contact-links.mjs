/** Scan and rewrite bare / bad phone and email links in HTML. */

const PHONE_RE =
  /(?:\+?1[\s.\-]?)?(?:\(?\d{3}\)?[\s.\-]?)\d{3}[\s.\-]?\d{4}\b/g;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const ANCHOR_RE = /(<a\b[^>]*>[\s\S]*?<\/a>)/gi;
const TEL_HREF_RE = /href=(["'])(tel:[^"']+)\1/gi;

export function phoneDigits(value) {
  return String(value ?? "").replace(/\D+/g, "");
}

/** @returns {string|null} tel:+1########## */
export function toE164Tel(value) {
  let digits = phoneDigits(value);
  if (digits.length === 10) digits = `1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) {
    return `tel:+${digits}`;
  }
  return null;
}

/**
 * @param {unknown} nap
 * @returns {{ phones: Map<string, string>, emails: Set<string> }}
 */
export function buildNapProfile(nap) {
  const phones = new Map();
  const emails = new Set();
  const locs = [];
  if (nap && typeof nap === "object") {
    if (Array.isArray(nap.locations)) locs.push(...nap.locations);
    if (nap.napInfo && typeof nap.napInfo === "object" && Array.isArray(nap.napInfo.locations)) {
      locs.push(...nap.napInfo.locations);
    }
  }
  for (const loc of locs) {
    if (!loc || typeof loc !== "object") continue;
    const phone = String(loc.phone ?? "").trim();
    const email = String(loc.email ?? "").trim().toLowerCase();
    const e164 = toE164Tel(phone);
    if (e164) {
      const key = phoneDigits(e164);
      if (!phones.has(key)) phones.set(key, phone || e164.slice(4));
    }
    if (email.includes("@")) emails.add(email);
  }
  return { phones, emails };
}

function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * @param {string} html
 * @param {{ phones: Map<string, string>, emails: Set<string> }} profile
 * @returns {{ html: string, issues: Array<{ type: string, found: string, want: string }> }}
 */
export function fixContactLinks(html, profile) {
  const issues = [];
  let next = String(html ?? "");
  if (!next) return { html: next, issues };

  next = next.replace(TEL_HREF_RE, (full, quote, href) => {
    const e164 = toE164Tel(href);
    if (!e164) return full;
    const key = phoneDigits(e164);
    if (!profile.phones.has(key)) return full;
    if (href === e164) return full;
    issues.push({ type: "bad_tel_href", found: href, want: e164 });
    return `href=${quote}${e164}${quote}`;
  });

  next = next
    .split(ANCHOR_RE)
    .map((part) => {
      if (!part) return part;
      if (/^<a\b/i.test(part)) return part;

      let chunk = part.replace(PHONE_RE, (raw) => {
        const e164 = toE164Tel(raw);
        if (!e164) return raw;
        const key = phoneDigits(e164);
        if (!profile.phones.has(key)) return raw;
        const display = profile.phones.get(key) || raw;
        issues.push({ type: "bare_phone", found: raw, want: e164 });
        return `<a href="${e164}">${escapeHtml(display)}</a>`;
      });

      chunk = chunk.replace(EMAIL_RE, (raw) => {
        const email = raw.trim();
        const lower = email.toLowerCase();
        const want = `mailto:${email}`;
        if (profile.emails.size > 0 && !profile.emails.has(lower)) {
          // Still link non-profile emails so clicks track; do not rewrite address.
        }
        issues.push({ type: "bare_email", found: email, want });
        return `<a href="${want}">${escapeHtml(email)}</a>`;
      });

      return chunk;
    })
    .join("");

  return { html: next, issues };
}

/**
 * Detect issues without requiring a full rewrite preview for already-linked content.
 * Uses fixContactLinks on a copy; safe for count.
 *
 * @param {string} html
 * @param {{ phones: Map<string, string>, emails: Set<string> }} profile
 */
export function scanContactLinks(html, profile) {
  return fixContactLinks(html, profile);
}

/**
 * @param {Array<{ id?: number, postId?: number, url?: string, title?: string, content?: string, post_content?: string }>} posts
 * @param {unknown} nap
 */
export function scanPosts(posts, nap) {
  const profile = buildNapProfile(nap);
  const fixes = [];
  let issueCount = 0;
  for (const post of posts) {
    if (!post || typeof post !== "object") continue;
    const content = String(post.content ?? post.post_content ?? "");
    if (!content) continue;
    const { issues } = scanContactLinks(content, profile);
    if (issues.length === 0) continue;
    const postId = Number(post.id ?? post.postId ?? 0);
    fixes.push({
      postId,
      url: String(post.url ?? ""),
      title: String(post.title ?? ""),
      issues,
    });
    issueCount += issues.length;
  }
  return {
    profilePhoneCount: profile.phones.size,
    profileEmailCount: profile.emails.size,
    issueCount,
    fixes,
  };
}
