import { logger } from "@/lib/logger";
import { getMetaModel } from "@/lib/optimization-settings-storage";
import { appendMasterInstructionsToSystemPrompt, ensureMasterInstructionsInMemory } from "@/lib/master-instructions-storage";
import { postOpenRouterAppChat } from "@/lib/openrouter-app-api";
import { openRouterMaxOutputTokens } from "@/lib/openrouter-stream-token-limits";

/**
 * AI-driven function to generate a SEO-optimized meta description
 * Creates a fresh, agentic meta description from WordPress content or keyword+title context.
 * Blog metas open on a concrete reader benefit (never the focus keyword or page title as the first words).
 * Page metas may weave the exact page title into a fluent opener when isPage is true.
 */
export async function generateMetaDescription(
  markdownContent: string, // This can be WordPress content OR minimal context (keyword + title)
  primaryKeyword: string,
  apiKey: string,
  siteId?: string,
  pageTitle?: string,
  isPage?: boolean
): Promise<string> {
  try {
    // CRITICAL: Meta description is INDEPENDENT - but can use WordPress content as context if available
    // Extract text content - remove HTML and markdown formatting
    const textContent = markdownContent
      .replace(/<[^>]*>/g, '') // Remove ALL HTML tags
      .replace(/^#+\s+/gm, '') // Remove headers
      .replace(/```[\s\S]*?```/g, '') // Remove code blocks
      .replace(/`[^`]+`/g, '') // Remove inline code
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1') // Convert links to text
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, '') // Remove images
      .replace(/\*\*([^*]+)\*\*/g, '$1') // Remove bold
      .replace(/\*([^*]+)\*/g, '$1') // Remove italic
      .replace(/\s+/g, ' ') // Normalize whitespace
      .trim()
      .substring(0, 3000); // Use up to 3000 chars if WordPress content is available

    const metaModel = getMetaModel(siteId);

    await ensureMasterInstructionsInMemory(siteId);

    const metaSystemBase = `You are an expert SEO meta description writer. Write ONLY concise meta descriptions for Google search results.

CRITICAL: This is a SEPARATE META DESCRIPTION for SEO, NOT an excerpt from the blog content, NOT a paragraph from the post, NOT a summary of the article.

You MUST create a BRAND NEW, FRESH meta description that is:
- Written specifically for Google search results (SERP)
- Optimized for click-through rate (CTR)
- Completely independent from the blog content

ABSOLUTE REQUIREMENTS:
- Target about 120-150 characters. Prefer a finished sentence over an exact count
- The line MUST end on a complete word (never mid-word like "justif")
- The line MUST end with . or ? or !
- ONE sentence or two short sentences maximum
${isPage ? `- Naturally FRONT-LOAD the exact page title at the very beginning of the description, woven into a fluent sentence (for example: "Emergency Plumbing Repair Edmonton – fast, reliable help when you need it most.")
- Do NOT wrap the title in quotes and do NOT repeat it multiple times` : `- Open on a concrete reader benefit (what the reader gains), never on the focus keyword or page title
- The first sentence must NOT start with the focus keyword or the page title
- Weave the topic in proper English later in the line. Never paste the raw focus keyword
- Never open with a stuffed query such as "Need {focus keyword}?" or "Looking for {focus keyword}?"
- Do NOT paste the page title into the description`}
- Include key service/benefit (GENERIC service terms, NOT business names)
- End with a clear call to action ("Learn more", "Discover", "Find out", "Get started")
- Plain text ONLY - NO HTML, NO <p> or <h2>, NO markdown (no ## or **), NO line breaks - one short line like a meta description
- Conversational, punchy, attention-grabbing
- Optimized for SERP - this appears in Google search results, make it compelling!

ABSOLUTE FORBIDDEN:
- NO copying text from the content - create something COMPLETELY NEW
- NO "Introduction" or any variation
- NO HTML tags (<p>, <h2>, <div>, &hellip;, etc.) and NO markdown (no ## headings, no **bold**) - PLAIN TEXT ONLY, one line
- NO generic openings ("This article", "In this guide", "Many residents", etc.)
- NO full paragraphs - this is a META DESCRIPTION, not blog content
- NO quotes around text
- NO labels ("Excerpt:", "Meta description:", "Description:", etc.)
- NO company names or competitor names - use GENERIC service terms only
- NO location + business name combinations
- NO ellipsis or truncation indicators (... or &hellip;)
- NO stopping mid-word to hit a character count
${isPage ? `` : `- NO keyword-led or title-led first sentence (wrong: "Hunter Douglas Dealer Sherwood Park. Plan a..." / right: "Plan a showroom visit for custom shades that fit your windows. Learn more.")`}
${isPage ? `
Example (with title naturally front-loaded):
Emergency Plumbing Repair Edmonton – fast, reliable help for burst pipes, leaks, and drain emergencies. Call now to get same-day service.` : `
Example (benefit opener; keyword may appear later, never first):
Plan moisture-resistant window coverings that hold up in humid rooms. Discover durable options and get started today.`}

Write one finished SERP line (about 120-150 characters). Finish the last word and end with . ? or !. This is a SEPARATE META DESCRIPTION for Google SERP, NOT a content excerpt. Create something FRESH and NEW, don't copy from the content.${isPage ? ' Always begin by naturally weaving in the exact page title at the start of the sentence (no quotes, no labels).' : ' Open on a reader benefit. Never start with the focus keyword or page title.'}`;

    const { content: excerptRaw } = await postOpenRouterAppChat({
      apiKey,
      model: metaModel,
      siteId,
      reasoning: { effort: "minimal", exclude: true },
      messages: [
          {
            role: "system",
            content: appendMasterInstructionsToSystemPrompt(metaSystemBase, siteId),
          },
          {
            role: "user",
            content: `Write a SEPARATE, AGENTIC META DESCRIPTION (about 120-150 characters) for this blog.

PAGE TITLE: "${pageTitle || primaryKeyword}"
PRIMARY KEYWORD: "${primaryKeyword}"

CRITICAL: This is a COMPLETELY INDEPENDENT meta description for Google SERP.
- It is NOT an excerpt from blog content
- It is NOT a paragraph from the post
- It is NOT a summary of the article
- It is a FRESH, NEW meta description written specifically for SEO

You MUST:
- Create a BRAND NEW meta description - do NOT copy text from the content below
- Write it specifically for Google search results (SERP optimization)
- Use GENERIC service terms (e.g., "dental care", "family dentistry", "dental services")
- NEVER include business names, company names, or competitor names
- Focus on the SERVICE/BENEFIT, not the business
- Make it compelling for click-through in search results
- Use the content below ONLY as context to understand the topic - create something NEW
- Finish on a complete word. End with . or ? or !. Never stop mid-word (wrong: "justif")
${isPage ? `
FRONT-LOAD TITLE NATURALLY:
- Start the description by naturally incorporating the exact PAGE TITLE at the very beginning of the sentence (no quotes, no "Title:" label)
- Example pattern: "Emergency Plumbing Repair Edmonton – fast, reliable help when you need it most. Call today for same-day service."
- Do NOT start with a question hook like "Looking for...?" or "Need...?" if it would push the title away from the beginning` : `
BENEFIT OPENER (REQUIRED):
- The first sentence must open on a concrete reader benefit
- Do NOT start with the PRIMARY KEYWORD or the PAGE TITLE (wrong: "Hunter Douglas Dealer Sherwood Park. Plan a...")
- Weave the topic later in proper English. Never paste the raw PRIMARY KEYWORD
- Never open with a stuffed query such as "Need ${primaryKeyword}?" or "Looking for ${primaryKeyword}?"
- Do NOT include the page title in the meta description`}

WordPress content (for context only - create a NEW meta description, don't copy):
${textContent.substring(0, 3000)}

Write ONLY one finished meta description line (about 120-150 characters). Plain text only: no HTML, no markdown, no headings, no paragraph breaks. Include a call to action. NO business names. Completely independent from content. Finish the last word and end with . ? or !:`
          }
        ],
      temperature: 0.7,
      maxTokens: openRouterMaxOutputTokens(),
    });

    let excerpt = excerptRaw.trim();
    
    // CRITICAL: Remove ALL HTML tags and entities (AI should not output these, but aggressive cleanup)
    excerpt = excerpt
      .replace(/<[^>]*>/g, '') // Remove ALL HTML tags
      .replace(/&hellip;/g, '') // Remove HTML ellipsis entity
      .replace(/&nbsp;/g, ' ') // Replace non-breaking space
      .replace(/&[a-z]+;/gi, '') // Remove any other HTML entities
      .replace(/\s+/g, ' ') // Normalize whitespace
      .trim();

    // CRITICAL: Strip any markdown so excerpt is plain text only (no h2, no paragraphs)
    excerpt = excerpt
      .replace(/^#+\s+/gm, '') // Remove markdown headings (##, ###)
      .replace(/\*\*([^*]+)\*\*/g, '$1') // Remove bold
      .replace(/\*([^*]+)\*/g, '$1') // Remove italic
      .replace(/\n+/g, ' ') // Collapse newlines to one line
      .replace(/\s+/g, ' ')
      .trim();
    
    // Remove quotes, labels, prefixes
    excerpt = excerpt
      .replace(/^["']|["']$/g, '')
      .replace(/^(Excerpt|Meta description|Description|Meta Description):\s*/i, '')
      .replace(/^Introduction:\s*/i, '')
      .replace(/^Many residents/i, '') // Remove common content openings
      .replace(/^This article/i, '')
      .replace(/^In this guide/i, '')
      .trim();
    
    // Final aggressive cleanup - remove any remaining HTML-like patterns
    if (excerpt.includes('<') || excerpt.includes('&')) {
      excerpt = excerpt.replace(/[<>&]/g, '').trim();
    }
    
    // Keep a finished sentence. Do not slice mid-word or append ellipsis.
    if (!excerpt || excerpt.length < 50) {
      excerpt = "Get clear next steps for your project. Learn more today.";
    }
    
    // CRITICAL: Final check - ensure NO HTML or content excerpt patterns
    if (excerpt.includes('<') || excerpt.includes('&') || excerpt.toLowerCase().includes('many residents') || excerpt.toLowerCase().startsWith('introduction')) {
      excerpt = excerpt.replace(/[<>&]/g, '').trim();
      if (excerpt.toLowerCase().startsWith('introduction')) {
        excerpt = excerpt.replace(/^introduction\s*/i, '').trim();
      }
    }
    
    return excerpt;
  } catch (error) {
    logger.warn('[Content Generator] Failed to generate AI excerpt:', error);
    throw error;
  }
}
