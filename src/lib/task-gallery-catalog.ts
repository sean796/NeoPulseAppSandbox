/**
 * Standard Neo Pulse task gallery catalog for one-click logging in Manager Tasks.
 */

export const TASK_GALLERY_CATEGORIES = [
  "content",
  "local",
  "reporting",
  "ops",
] as const;

export type TaskGalleryCategory = (typeof TASK_GALLERY_CATEGORIES)[number];

export const TASK_GALLERY_CATEGORY_LABELS: Record<TaskGalleryCategory, string> = {
  content: "Content & Blog",
  local: "Local & Entity",
  reporting: "Reporting & Audits",
  ops: "Ads & Site Ops",
};

export type TaskGalleryItem = {
  id: string;
  keyword: string;
  title: string;
  description: string;
  category: TaskGalleryCategory;
};

export const TASK_GALLERY_ITEMS: TaskGalleryItem[] = [
  {
    id: "blog-optimization",
    keyword: "blog-optimization",
    title: "Blog optimization",
    description:
      "Reworked and optimized the client's blog posts using the new Pulse optimization flow.",
    category: "content",
  },
  {
    id: "new-blog-posts",
    keyword: "new-blog-posts",
    title: "New blog posts",
    description: "Wrote and published new blog posts for the client this week.",
    category: "content",
  },
  {
    id: "meta-optimizer",
    keyword: "meta-optimizer",
    title: "Meta optimization",
    description: "Updated titles and meta descriptions across key pages for clearer search snippets.",
    category: "content",
  },
  {
    id: "content-gap-check",
    keyword: "content-gap-check",
    title: "Content gap check",
    description: "Ran a content gap check and flagged missing topics the client should cover next.",
    category: "content",
  },
  {
    id: "post-creator",
    keyword: "post-creator",
    title: "Post creator package",
    description: "Built a fresh post package in Pulse for the client's editorial calendar.",
    category: "content",
  },
  {
    id: "press-release",
    keyword: "press-release",
    title: "Press release",
    description: "Drafted and published a press release for the client.",
    category: "content",
  },
  {
    id: "sap-pages",
    keyword: "sap-pages",
    title: "SAP / service-area pages",
    description: "Created or refreshed service-area pages for the client's local markets.",
    category: "local",
  },
  {
    id: "entity-pages",
    keyword: "entity-pages",
    title: "Entity pages",
    description: "Built or updated entity landing pages for stronger local relevance.",
    category: "local",
  },
  {
    id: "nap-contact-check",
    keyword: "nap-contact-check",
    title: "NAP and contact check",
    description: "Checked name, address, phone, and contact links for consistency across the site.",
    category: "local",
  },
  {
    id: "money-page-links",
    keyword: "money-page-links",
    title: "Money page internal links",
    description: "Strengthened internal links into the client's main money pages.",
    category: "local",
  },
  {
    id: "gsc-reporting",
    keyword: "gsc-reporting",
    title: "GSC reporting",
    description: "Pulled Search Console reporting and reviewed organic movement for the period.",
    category: "reporting",
  },
  {
    id: "ppc-reporting",
    keyword: "ppc-reporting",
    title: "PPC reporting",
    description: "Pulled Google Ads reporting and reviewed paid performance for the period.",
    category: "reporting",
  },
  {
    id: "chatgpt-website-audit",
    keyword: "chatgpt-website-audit",
    title: "ChatGPT website audit",
    description: "Ran a ChatGPT website audit and captured the main site findings.",
    category: "reporting",
  },
  {
    id: "dfs-llm-article-audit",
    keyword: "dfs-llm-article-audit",
    title: "DFS LLM article audit",
    description: "Audited article visibility in LLM and DFS results and noted follow-up actions.",
    category: "reporting",
  },
  {
    id: "research-export",
    keyword: "research-export",
    title: "Research export",
    description: "Exported Local Dominator research for planning and content briefs.",
    category: "reporting",
  },
  {
    id: "cannibalization-audit",
    keyword: "cannibalization-audit",
    title: "Cannibalization audit",
    description: "Reviewed overlapping posts and mapped redirects to reduce competition between URLs.",
    category: "reporting",
  },
  {
    id: "tracking-setup",
    keyword: "tracking-setup",
    title: "Tracking and forms setup",
    description:
      "Updated forms, hidden fields, and webhooks so lead tracking and test leads work correctly.",
    category: "ops",
  },
  {
    id: "meta-ads-setup",
    keyword: "meta-ads-setup",
    title: "Meta ads and asset setup",
    description:
      "Connected Meta assets, Instagram access, and ad accounts into Neo Business Manager.",
    category: "ops",
  },
  {
    id: "google-ads-hygiene",
    keyword: "google-ads-hygiene",
    title: "Google Ads hygiene",
    description: "Cleaned up Google Ads access, budgets, or pacing issues for the account.",
    category: "ops",
  },
];

export function searchTaskGalleryItems(
  items: TaskGalleryItem[],
  query: string,
  category: TaskGalleryCategory | "all",
): TaskGalleryItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((item) => {
    if (category !== "all" && item.category !== category) return false;
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.description.toLowerCase().includes(q) ||
      item.keyword.toLowerCase().includes(q) ||
      TASK_GALLERY_CATEGORY_LABELS[item.category].toLowerCase().includes(q)
    );
  });
}
