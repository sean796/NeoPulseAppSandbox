/** One post at a time: research it, then write it, then the next. */
export const AUTO_SEO_RESEARCH_CONCURRENCY = 1;
/** One post in optimize, fact check, and upload at a time. */
export const AUTO_SEO_CONTENT_CONCURRENCY = 1;
/** Do not buffer extra researched posts ahead of the one being written. */
export const AUTO_SEO_RESEARCH_READY_BUFFER = 1;

export type AutoSeoPipelinePost = {
  idx: number;
  pos: number;
};

export type AutoSeoReadyJob<TDigest> = AutoSeoPipelinePost & {
  digest: TDigest;
};

export type RunAutoSeoResearchContentPipelineArgs<TDigest> = {
  posts: readonly AutoSeoPipelinePost[];
  researchConcurrency?: number;
  contentConcurrency?: number;
  readyBuffer?: number;
  isCurrent: () => boolean;
  /** Return digest when research+read succeeded; null to skip content for this post. */
  runResearch: (post: AutoSeoPipelinePost) => Promise<TDigest | null>;
  runContent: (job: AutoSeoReadyJob<TDigest>) => Promise<void>;
  /** Optional: called when a single post throws so the batch can keep going. */
  onPostError?: (post: AutoSeoPipelinePost, error: unknown) => void;
};

/**
 * Finish one post before starting the next: research, then write, then the next URL.
 * A single post failure never stops the rest of the batch.
 */
export async function runAutoSeoResearchContentPipeline<TDigest>(
  args: RunAutoSeoResearchContentPipelineArgs<TDigest>,
): Promise<void> {
  for (const post of args.posts) {
    if (!args.isCurrent()) return;
    try {
      const digest = await args.runResearch(post);
      if (!args.isCurrent()) return;
      if (digest == null) continue;
      await args.runContent({ ...post, digest });
    } catch (error) {
      args.onPostError?.(post, error);
      // Never halt the batch on a single post failure.
    }
  }
}
