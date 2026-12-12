/**
 * Parse WordPress HTML into named sections and render Exact Before & After docs.
 */
import { marked } from "marked";

marked.setOptions({ breaks: true, gfm: true });

export function esc(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\u2014/g, ", ")
    .replace(/\u2013/g, "-");
}

export function cell(value, empty = "") {
  const t = String(value ?? "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, " ")
    .trim();
  return t || empty;
}

function same(a, b) {
  return cell(a) === cell(b);
}

function plain(html) {
  return cell(
    String(html ?? "")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  );
}

function paragraphsIn(html) {
  const out = [];
  const re = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let m;
  while ((m = re.exec(html))) {
    const t = plain(m[1]);
    if (t) out.push(t);
  }
  return out;
}

function linksIn(html, host) {
  const out = [];
  const re = /<a[^>]+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html))) {
    const href = cell(m[1]);
    if (!href) continue;
    const internal = (host && href.includes(host)) || href.startsWith("/");
    const external = /^https?:\/\//i.test(href);
    if (!internal && !external) continue;
    out.push({
      href,
      text: plain(m[2]) || href,
      kind: internal ? "internal" : "research",
    });
  }
  return out;
}

function faqsIn(html) {
  const out = [];
  const summaryRe = /<summary\b[^>]*>([\s\S]*?)<\/summary>([\s\S]*?)(?=<summary\b|$)/gi;
  let m;
  while ((m = summaryRe.exec(html))) {
    const question = plain(m[1]);
    if (!question) continue;
    const answer = paragraphsIn(m[2]).join(" ") || plain(m[2]);
    out.push({ question, answer });
  }
  if (out.length) return out;
  const qaRe = /(?:^|\n)\s*(?:Q(?:uestion)?\s*\d*[:.]?\s*)(.+\?)\s*(?:\n|<br\s*\/?>)\s*(?:A(?:nswer)?\s*\d*[:.]?\s*)?([\s\S]*?)(?=(?:\n\s*Q(?:uestion)?\s*\d*[:.])|$)/gi;
  while ((m = qaRe.exec(String(html)))) {
    const question = plain(m[1]);
    const answer = plain(m[2]);
    if (question) out.push({ question, answer });
  }
  return out;
}

export function parsePageHtml(html, host) {
  const src = String(html ?? "");
  const headings = [];
  const headingRe = /<h([2-3])\b[^>]*>([\s\S]*?)<\/h\1>/gi;
  let m;
  while ((m = headingRe.exec(src))) {
    const title = plain(m[2]);
    if (!title) continue;
    headings.push({
      title,
      start: m.index,
      end: m.index + m[0].length,
    });
  }
  const firstHeading = headings[0]?.title || "";
  const answerHtml = src.slice(0, headings[0]?.start ?? src.length);
  const sections = headings.map((heading, index) => {
    const nextStart = headings[index + 1]?.start ?? src.length;
    const body = src.slice(heading.end, nextStart);
    return {
      heading: heading.title,
      paragraphs: paragraphsIn(body),
      links: linksIn(body, host),
    };
  });
  return {
    firstHeading,
    answerParagraphs: paragraphsIn(answerHtml),
    answerLinks: linksIn(answerHtml, host),
    headings: headings.map((h) => h.title),
    sections,
    faqs: faqsIn(src),
  };
}

function answerLabel(parsed) {
  return parsed.firstHeading
    ? `Answer paragraph above ${parsed.firstHeading}`
    : "Answer paragraph at the top of the page";
}

function pushChanged(rows, element, beforeVal, afterVal) {
  if (same(beforeVal, afterVal)) return;
  rows.push({ element, before: cell(beforeVal), after: cell(afterVal) });
}

function linkKey(link) {
  return `${link.kind}|${link.href}`;
}

function uniqueLinks(links) {
  const byHref = new Map();
  for (const link of Array.isArray(links) ? links : []) {
    const key = linkKey(link);
    const prev = byHref.get(key);
    if (!prev) {
      byHref.set(key, link);
      continue;
    }
    if (prev.text === prev.href && link.text !== link.href) byHref.set(key, link);
  }
  return Array.from(byHref.values());
}

function sectionNameForAnswer(parsed) {
  return parsed.firstHeading ? `above ${parsed.firstHeading}` : "the top of the page";
}

function liveJoin(parts) {
  return parts.map((part) => cell(part)).filter(Boolean).join(" ");
}

function sectionLive(section) {
  if (!section) return "";
  return liveJoin(section.paragraphs || []) || cell(section.heading);
}

function pageLive(parsed, page) {
  return (
    liveJoin(parsed?.answerParagraphs || []) ||
    sectionLive(parsed?.sections?.[0]) ||
    cell(parsed?.firstHeading) ||
    cell(page?.after?.title) ||
    cell(page?.after?.googleTitle)
  );
}

function afterForRemovedLink(section, anchor, fallback) {
  const hit = (section?.paragraphs || []).find((paragraph) => paragraph.includes(anchor));
  return cell(hit) || sectionLive(section) || cell(fallback);
}

function addLinkRows(rows, section, beforeLinks, afterLinks, isNew, fallback, liveSection) {
  const beforeUnique = uniqueLinks(beforeLinks);
  const afterUnique = uniqueLinks(afterLinks);
  const beforeMap = new Map(beforeUnique.map((l) => [linkKey(l), l]));
  const afterMap = new Map(afterUnique.map((l) => [linkKey(l), l]));
  if (isNew) {
    for (const link of afterUnique) {
      const label =
        link.kind === "research"
          ? `Research citation in ${section}: ${link.text}`
          : `Internal link in ${section}: ${link.text}`;
      rows.push({ element: label, after: `${link.text} (${link.href})` });
    }
    return;
  }
  for (const link of afterUnique) {
    const prev = beforeMap.get(linkKey(link));
    if (prev && same(prev.text, link.text)) continue;
    const label =
      link.kind === "research"
        ? `Research citation in ${section}: ${link.text}`
        : `Internal link in ${section}: ${link.text}`;
    rows.push({
      element: label,
      before: prev ? `${prev.text} (${prev.href})` : "",
      after: `${link.text} (${link.href})`,
    });
  }
  for (const link of beforeUnique) {
    if (afterMap.has(linkKey(link))) continue;
    const label =
      link.kind === "research"
        ? `Research citation in ${section}: ${link.text}`
        : `Internal link in ${section}: ${link.text}`;
    rows.push({
      element: label,
      before: `${link.text} (${link.href})`,
      after: afterForRemovedLink(liveSection, link.text, fallback),
    });
  }
}

function faqLive(faq) {
  if (!faq) return "";
  return liveJoin([faq.question, faq.answer]);
}

function addFaqRows(rows, beforeFaqs, afterFaqs, isNew, fallback) {
  const beforeByQ = new Map(beforeFaqs.map((f) => [f.question, f]));
  const afterByQ = new Map(afterFaqs.map((f) => [f.question, f]));
  if (isNew) {
    for (const faq of afterFaqs) {
      rows.push({ element: `FAQ question: ${faq.question}`, after: faq.question });
      if (faq.answer) rows.push({ element: `FAQ answer for: ${faq.question}`, after: faq.answer });
    }
    return;
  }
  for (const faq of afterFaqs) {
    const prev = beforeByQ.get(faq.question);
    if (!prev) {
      rows.push({ element: `FAQ question: ${faq.question}`, before: "", after: faq.question });
      if (faq.answer) rows.push({ element: `FAQ answer for: ${faq.question}`, before: "", after: faq.answer });
      continue;
    }
    if (!same(prev.answer, faq.answer)) {
      rows.push({
        element: `FAQ answer for: ${faq.question}`,
        before: cell(prev.answer),
        after: cell(faq.answer) || faqLive(faq) || cell(fallback),
      });
    }
  }
  for (let i = 0; i < beforeFaqs.length; i += 1) {
    const faq = beforeFaqs[i];
    if (afterByQ.has(faq.question)) continue;
    rows.push({
      element: `FAQ question: ${faq.question}`,
      before: faq.question,
      after: faqLive(afterFaqs[i]) || faqLive(afterFaqs[afterFaqs.length - 1]) || cell(fallback),
    });
  }
}

function addHeadingRows(rows, beforeHeadings, afterHeadings, fallback) {
  const max = Math.max(beforeHeadings.length, afterHeadings.length);
  for (let i = 0; i < max; i += 1) {
    const before = beforeHeadings[i] || "";
    const after = afterHeadings[i] || "";
    if (before && after && !same(before, after)) {
      rows.push({ element: `Heading: ${before}`, before, after });
    } else if (!before && after) {
      rows.push({ element: `Heading added: ${after}`, before: "", after });
    } else if (before && !after) {
      rows.push({
        element: `Heading removed: ${before}`,
        before,
        after: afterHeadings[afterHeadings.length - 1] || cell(fallback),
      });
    }
  }
}

function addParagraphRows(rows, sectionLabelPrefix, beforeParas, afterParas, isNew, fallback) {
  const max = Math.max(beforeParas.length, afterParas.length);
  const sectionAfter = liveJoin(afterParas) || cell(fallback);
  for (let i = 0; i < max; i += 1) {
    const before = beforeParas[i] || "";
    const after = afterParas[i] || "";
    const element = `Paragraph ${i + 1} in ${sectionLabelPrefix}`;
    if (isNew) {
      if (after) rows.push({ element, after });
      continue;
    }
    if (same(before, after)) continue;
    rows.push({ element, before, after: after || sectionAfter });
  }
}

function seoRows(page, isNew) {
  const after = page.after || {};
  const before = page.before || {};
  const rows = [];
  const fields = [
    ["Page Title (H1)", before.title, after.title],
    ["Google Title", before.googleTitle, after.googleTitle],
    ["Meta Description", before.metaDescription, after.metaDescription],
    ["Focus Keyword", before.focusKeyword, after.focusKeyword],
  ];
  for (const [element, beforeVal, afterVal] of fields) {
    if (isNew) {
      if (cell(afterVal)) rows.push({ element, after: cell(afterVal) });
      continue;
    }
    pushChanged(rows, element, beforeVal, afterVal);
  }
  return rows;
}

export function rowsForPage(page) {
  if (!page?.ok || !page.after) {
    return {
      ok: false,
      error: cell(page?.error, "Could not read live WordPress page"),
      rows: [{ element: "Page", before: "", after: cell(page?.error, "Could not read live WordPress page") }],
    };
  }
  const isNew = page.kind === "new";
  if (!isNew && !page.before) {
    return {
      ok: true,
      error: "",
      rows: [],
    };
  }
  const afterHtml = String(page.after.html || "");
  if (!afterHtml.trim()) {
    return {
      ok: false,
      error: "Page HTML was empty, so sections could not be named",
      rows: [{ element: "Page", before: "", after: "Page HTML was empty, so sections could not be named" }],
    };
  }
  const host = page.host || "";
  const afterParsed = parsePageHtml(afterHtml, host);
  const rows = seoRows(page, isNew);
  if (isNew) {
    afterParsed.answerParagraphs.forEach((text, i) => {
      rows.push({
        element: i === 0 ? answerLabel(afterParsed) : `${answerLabel(afterParsed)}, paragraph ${i + 1}`,
        after: text,
      });
    });
    addLinkRows(rows, sectionNameForAnswer(afterParsed), [], afterParsed.answerLinks, true);
    for (const heading of afterParsed.headings) {
      rows.push({ element: `Heading: ${heading}`, after: heading });
    }
    for (const section of afterParsed.sections) {
      addParagraphRows(rows, section.heading, [], section.paragraphs, true);
      addLinkRows(rows, section.heading, [], section.links, true);
    }
    addFaqRows(rows, [], afterParsed.faqs, true);
    return { ok: true, error: "", rows };
  }

  const beforeHtml = String(page.before.html || "");
  if (!beforeHtml.trim()) {
    return {
      ok: false,
      error: "Earlier revision HTML was empty, so section changes could not be named",
      rows: [{ element: "Page", before: "", after: "Earlier revision HTML was empty, so section changes could not be named" }],
    };
  }
  const beforeParsed = parsePageHtml(beforeHtml, host);
  const livePage = pageLive(afterParsed, page);
  const answerName = answerLabel(afterParsed.firstHeading ? afterParsed : beforeParsed);
  const liveAnswer = liveJoin(afterParsed.answerParagraphs) || livePage;
  const maxAnswer = Math.max(beforeParsed.answerParagraphs.length, afterParsed.answerParagraphs.length);
  for (let i = 0; i < maxAnswer; i += 1) {
    const before = beforeParsed.answerParagraphs[i] || "";
    const after = afterParsed.answerParagraphs[i] || "";
    if (same(before, after)) continue;
    rows.push({
      element: i === 0 ? answerName : `${answerName}, paragraph ${i + 1}`,
      before,
      after: after || liveAnswer,
    });
  }
  const answerSection = {
    heading: sectionNameForAnswer(afterParsed.firstHeading ? afterParsed : beforeParsed),
    paragraphs: afterParsed.answerParagraphs,
    links: afterParsed.answerLinks,
  };
  addLinkRows(
    rows,
    sectionNameForAnswer(afterParsed.firstHeading ? afterParsed : beforeParsed),
    beforeParsed.answerLinks,
    afterParsed.answerLinks,
    false,
    liveAnswer,
    answerSection,
  );
  addHeadingRows(rows, beforeParsed.headings, afterParsed.headings, livePage);

  const sectionCount = Math.max(beforeParsed.sections.length, afterParsed.sections.length);
  for (let i = 0; i < sectionCount; i += 1) {
    const prev = beforeParsed.sections[i] || { heading: "", paragraphs: [], links: [] };
    const section = afterParsed.sections[i];
    const label = section?.heading || prev.heading;
    const fallback = section ? sectionLive(section) || livePage : livePage;
    addParagraphRows(rows, label, prev.paragraphs, section?.paragraphs || [], false, fallback);
    addLinkRows(rows, label, prev.links, section?.links || [], false, fallback, section || { paragraphs: [], heading: label });
  }
  addFaqRows(rows, beforeParsed.faqs, afterParsed.faqs, false, livePage);
  for (const row of rows) {
    if (!cell(row.after)) row.after = livePage;
  }
  return { ok: true, error: "", rows };
}

function pageKind(page) {
  return page.kind === "new" ? "New Page" : "Updated Page";
}

function originalTaskHtml(tasks) {
  const list = Array.isArray(tasks) ? tasks : [];
  if (!list.length) return "";
  return list
    .map((task) => {
      const title = cell(task?.title);
      const description = String(task?.description ?? "")
        .replace(/\u2014/g, ", ")
        .replace(/\u2013/g, "-")
        .trim();
      const body = description ? String(marked.parse(description)) : "";
      return `<h2 style="font-family:Lato,Arial,sans-serif;font-size:15pt;margin:0 0 8px;">Original Task</h2>
  <p style="margin:0 0 12px;font-weight:700;">${esc(title)}</p>
  ${body}`;
    })
    .join("");
}

export function renderHtml(doc) {
  const domain = doc.host === "portfolio" ? "portfolio client sites" : doc.host;
  const pages = Array.isArray(doc.pages) ? doc.pages : [];
  const pageErrors = [];
  const pageHtml = pages
    .map((page, index) => {
      const after = page.after || {};
      const heading = cell(after.title, page.client || "Page");
      const url = cell(after.url, "");
      const clientPrefix = page.client && doc.host === "portfolio" ? `${page.client}: ` : "";
      const built = rowsForPage(page);
      if (!built.ok) pageErrors.push({ title: heading, error: built.error });
      const isNew = page.kind === "new";
      const rows = built.rows
        .map((row, rowIndex) => {
          const bg = rowIndex % 2 === 1 ? "#f9fafb" : "#ffffff";
          if (isNew) {
            return `<tr style="background-color:${bg};">
            <td width="28%" valign="top" style="border:1px solid #e4e4e7;padding:10px;font-weight:700;width:28%;">${esc(row.element)}</td>
            <td width="72%" valign="top" style="border:1px solid #e4e4e7;padding:10px;width:72%;">${esc(row.after)}</td>
          </tr>`;
          }
          return `<tr style="background-color:${bg};">
            <td width="28%" valign="top" style="border:1px solid #e4e4e7;padding:10px;font-weight:700;width:28%;">${esc(row.element)}</td>
            <td width="34%" valign="top" style="border:1px solid #e4e4e7;padding:10px;width:34%;">${esc(row.before)}</td>
            <td width="38%" valign="top" style="border:1px solid #e4e4e7;padding:10px;width:38%;">${esc(row.after)}</td>
          </tr>`;
        })
        .join("");
      const header = isNew
        ? `<tr style="background-color:#18181b;color:#ffffff;">
            <th align="left" width="28%" style="border:1px solid #e4e4e7;padding:10px;width:28%;">Element</th>
            <th align="left" width="72%" style="border:1px solid #e4e4e7;padding:10px;width:72%;">Content</th>
          </tr>`
        : `<tr style="background-color:#18181b;color:#ffffff;">
            <th align="left" width="28%" style="border:1px solid #e4e4e7;padding:10px;width:28%;">Element</th>
            <th align="left" width="34%" style="border:1px solid #e4e4e7;padding:10px;width:34%;">Before</th>
            <th align="left" width="38%" style="border:1px solid #e4e4e7;padding:10px;width:38%;">After</th>
          </tr>`;
      const breakStyle = index === 0 ? "" : "page-break-before:always;";
      return `<h2 style="font-family:Lato,Arial,sans-serif;font-size:15pt;margin:22px 0 8px;${breakStyle}">${index + 1}. ${esc(clientPrefix + heading)} (${pageKind(page)})</h2>
        <p style="margin:0 0 12px;"><a href="${esc(url)}">${esc(url)}</a></p>
        <table width="100%" cellpadding="10" cellspacing="0" style="border-collapse:collapse;font-family:Lato,Arial,sans-serif;font-size:12pt;">
          <thead>${header}</thead>
          <tbody>${rows}</tbody>
        </table>`;
    })
    .join("");

  const next =
    pages.some((p) => p.after?.status === "future")
      ? "Review the scheduled preview links above before the publish dates and confirm titles, local details, and internal links. After each page goes live, check Search Console indexing."
      : "Review the live pages above and confirm the quoted Before and After copy matches what is published. Check Search Console clicks for these URLs over the next 30 days.";

  const title = `${doc.client}: ${doc.title}`;
  return {
    html: `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>${esc(title)}</title></head>
<body style="font-family:Lato,Arial,sans-serif;font-size:12pt;line-height:1.6;color:#111827;padding:24px;">
  <h1 style="margin:0 0 8px;font-size:20pt;">${esc(title)}</h1>
  <p style="margin:0 0 10px;color:#3f3f46;">Exact Before &amp; After Change Log · December 11, 2026 · ${esc(domain)}</p>
  <div style="height:4px;background-color:#84bd00;margin:0 0 22px;"></div>
  ${originalTaskHtml(doc.originalTasks)}
  ${pageHtml}
  <h2 style="margin:26px 0 8px;">Next Step</h2>
  <p>${esc(next)}</p>
</body></html>`,
    pageErrors,
  };
}
