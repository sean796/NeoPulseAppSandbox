import { isFaqStyleHeadingTitle } from "@/lib/content-generation/faq-heading-policy";
import { logger } from "@/lib/logger";

export type HarnessSectionIsolatedResult = {
  html: string;
  dropped: boolean;
};

/** FAQ-style H2s are appended later as flo-faq; title matcher kept for callers. */
export function isSkippableFaqHarnessSection(title: string): boolean {
  return isFaqStyleHeadingTitle(title);
}

/**
 * Run one harness section in a single pass without retrying or aborting the post.
 */
export async function runHarnessSectionIsolated(args: {
  title: string;
  run: () => Promise<string>;
  onProgress?: (message: string) => void;
}): Promise<HarnessSectionIsolatedResult> {
  const title = args.title.trim() || "section";
  try {
    const html = (await args.run()).trim();
    return { html, dropped: false };
  } catch (err) {
    const lastMsg = err instanceof Error ? err.message : String(err);
    logger.warn(`[Bulk Harness] Section "${title}" failed; continuing without it: ${lastMsg}`);
    return { html: "", dropped: true };
  }
}
