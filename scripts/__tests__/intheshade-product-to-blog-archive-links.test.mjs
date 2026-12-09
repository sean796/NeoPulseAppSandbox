import test from "node:test";
import assert from "node:assert/strict";
import {
  BLOG_ARCHIVE_URL,
  extractUnlinkedParagraphs,
  hasBlogArchiveLink,
  wrapExactAnchorInHtml,
} from "../intheshade-product-to-blog-archive-links.mjs";

test("hasBlogArchiveLink detects absolute and relative /blog/ links", () => {
  assert.equal(hasBlogArchiveLink('<p>Read our <a href="https://intheshadeflorida.com/blog/">blog</a>.</p>'), true);
  assert.equal(hasBlogArchiveLink('<p>See <a href="/blog/">guides</a>.</p>'), true);
  assert.equal(hasBlogArchiveLink('<p>See <a href="https://intheshadeflorida.com/blog/some-post/">post</a>.</p>'), false);
  assert.equal(hasBlogArchiveLink("<p>No links here at all.</p>"), false);
});

test("extractUnlinkedParagraphs skips paragraphs that already contain links or are too short", () => {
  const html = `
    <p>Short.</p>
    <p>This paragraph already has an <a href="/contact/">existing link</a> inside it so skip it.</p>
    <p>Explore custom window treatment ideas and light control options for coastal Florida homes.</p>
  `;
  const paras = extractUnlinkedParagraphs(html);
  assert.equal(paras.length, 1);
  assert.match(paras[0].plain, /window treatment ideas/);
});

test("wrapExactAnchorInHtml wraps verbatim 2-6 word anchor once and rejects invalid anchors", () => {
  const html = "<p>Explore custom window treatment ideas and light control options for coastal Florida homes.</p>";
  const [para] = extractUnlinkedParagraphs(html);

  const wrapped = wrapExactAnchorInHtml(html, para, "window treatment ideas", BLOG_ARCHIVE_URL);
  assert.equal(
    wrapped,
    `<p>Explore custom <a href="${BLOG_ARCHIVE_URL}">window treatment ideas</a> and light control options for coastal Florida homes.</p>`,
  );

  assert.equal(wrapExactAnchorInHtml(html, para, "ideas", BLOG_ARCHIVE_URL), null);
  assert.equal(wrapExactAnchorInHtml(html, para, "not present in paragraph", BLOG_ARCHIVE_URL), null);
});
