import { useEffect } from "react";
import { usePulseAssistContext } from "@/contexts/pulse-assist-context";
import type { PulseAssistOverviewBridge } from "@/contexts/pulse-assist-context";

export type UsePulseAssistOverviewBridgeArgs = {
  sitemapSource: string;
  expandedPageUrl: string | null;
  expandedPageTitle?: string | null;
  postId?: number | null;
};

export function buildOverviewBridgeSyncPatch(
  args: UsePulseAssistOverviewBridgeArgs,
): Pick<PulseAssistOverviewBridge, "sitemapSource" | "expandedPageUrl" | "expandedPageTitle" | "postId"> {
  const postId = typeof args.postId === "number" && args.postId > 0 ? args.postId : 0;
  return {
    sitemapSource: args.sitemapSource,
    expandedPageUrl: args.expandedPageUrl,
    expandedPageTitle: args.expandedPageTitle ?? null,
    postId,
  };
}

export function usePulseAssistOverviewBridge({
  sitemapSource,
  expandedPageUrl,
  expandedPageTitle,
  postId,
}: UsePulseAssistOverviewBridgeArgs): void {
  const { setOverviewBridge } = usePulseAssistContext();

  useEffect(() => {
    setOverviewBridge(
      buildOverviewBridgeSyncPatch({ sitemapSource, expandedPageUrl, expandedPageTitle, postId }),
    );
  }, [sitemapSource, expandedPageUrl, expandedPageTitle, postId, setOverviewBridge]);
}
