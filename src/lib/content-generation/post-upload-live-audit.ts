import { getWordPressPostContent, updateWordPressPost } from "@/lib/wordpress-api";
import {
  type AuditInternalLinkTarget,
  runHarnessHtmlQualityControl,
  scanHarnessHtmlContentDefects,
} from "@/lib/content-generation/harness-html-quality-control";
import { logger } from "@/lib/logger";

export type PostUploadLiveAuditArgs = {
  siteUrl: string;
  username: string;
  appPassword: string;
  postId: number;
  title: string;
  excerpt?: string;
  status: "draft" | "publish" | "future";
  postType?: "post" | "service-area" | string;
  postTypeEndpoint?: string;
  slug?: string;
  apiKey?: string;
  model?: string;
  siteId?: string | null;
  /** Verified internal site URLs so the Neo MCP live audit can repoint or unwrap off-topic internal links. */
  validInternalLinks?: AuditInternalLinkTarget[];
  onProgress?: (message: string) => void;
};

/**
 * Post-upload live WordPress audit & auto-fix:
 * Reads back the actual saved post_content from WordPress via Neo MCP/REST, scans it for any
 * HTML, JSON-LD, NAP, table, or truncated-sentence defects, and if anything is broken, repairs
 * and updates the live WordPress post automatically. Non-fatal on network/read errors.
 */
export async function auditAndRepairLiveWordPressPost(
  args: PostUploadLiveAuditArgs,
): Promise<{ audited: boolean; repaired: boolean; defectCount: number }> {
  if (!args.postId || !args.siteUrl?.trim()) {
    return { audited: false, repaired: false, defectCount: 0 };
  }
  try {
    args.onProgress?.("Auditing live WordPress post via Neo MCP...");
    const endpoint = args.postTypeEndpoint?.trim() || "posts";
    const subtype = endpoint === "pages" ? "page" : endpoint === "posts" ? "post" : endpoint;
    const fetched = await getWordPressPostContent(
      args.siteUrl,
      args.username,
      args.appPassword,
      [args.postId],
      undefined,
      [{ id: args.postId, subtype }],
      { restEndpointHints: [endpoint] },
    );
    const liveHtml = fetched?.posts?.[0]?.content?.trim() ?? "";
    if (!liveHtml) {
      return { audited: false, repaired: false, defectCount: 0 };
    }

    const defects = scanHarnessHtmlContentDefects(liveHtml);
    args.onProgress?.(
      defects.length > 0
        ? `Running AISEO, internal link relevance & HTML audit (${defects.length} pre-flagged issue(s)) on live WordPress post via Neo MCP...`
        : "Running full AISEO, internal link relevance & HTML audit on live WordPress post via Neo MCP...",
    );
    const repairedHtml = await runHarnessHtmlQualityControl({
      html: liveHtml,
      apiKey: args.apiKey,
      model: args.model,
      siteId: args.siteId ?? null,
      siteUrl: args.siteUrl,
      validInternalLinks: args.validInternalLinks,
      alwaysRunEditorialAudit: true,
    });
    if (!repairedHtml?.trim() || repairedHtml.trim() === liveHtml.trim()) {
      return { audited: true, repaired: false, defectCount: defects.length };
    }

    const wpStatus: "draft" | "publish" =
      args.status === "draft" ? "draft" : "publish";
    await updateWordPressPost(
      args.siteUrl,
      args.username,
      args.appPassword,
      args.postId,
      args.title,
      repairedHtml,
      args.excerpt,
      wpStatus,
      args.postType || "post",
      undefined,
      undefined,
      undefined,
      args.slug,
      endpoint,
    );
    logger.success(
      `[Live WP Audit] Repaired ${defects.length} defect(s) on live post #${args.postId}`,
    );
    return { audited: true, repaired: true, defectCount: defects.length };
  } catch (err) {
    logger.warn("[Live WP Audit] Post-upload live audit skipped (non-fatal):", err);
    return { audited: false, repaired: false, defectCount: 0 };
  }
}
