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
 * Run one harness section without aborting the row.
 * Every section (including FAQ and empty table cells): one pass, then one retry, then drop.
 * Never invents substitute HTML.
 */
export async function runHarnessSectionIsolated(args: {
  title: string;
  run: () => Promise<string>;
  onProgress?: (message: string) => void;
}): Promise<HarnessSectionIsolatedResult> {
  const title = args.title.trim() || "section";
  const maxAttempts = 2;
  let lastMsg = "";
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const html = (await args.run()).trim();
      return { html, dropped: false };
    } catch (err) {
      lastMsg = err instanceof Error ? err.message : String(err);
      if (attempt >= maxAttempts) break;
      logger.warn(`[Bulk Harness] Section "${title}" failed; retrying: ${lastMsg}`);
      args.onProgress?.(`Retrying section "${title}" once…`);
    }
  }
  logger.warn(`[Bulk Harness] Section "${title}" failed after retry; dropping: ${lastMsg}`);
  args.onProgress?.(`Dropped section "${title}" after one retry; posting the rest.`);
  return { html: "", dropped: true };
}
