import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import {
  buildBlogTableUsageDownloadText,
  fetchBlogTableUsageLivePrompt,
} from "@/lib/blog-table-usage/blog-table-usage-live-prompt";
import { Button } from "@/ui";

function downloadBlogTableUsageTxt(livePrompt: string) {
  const content = buildBlogTableUsageDownloadText(livePrompt);
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "blog-table-usage.txt";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Standing blog table rules (visible under Google SEO Rules on every content run). */
export function BlogTableUsageRunDetail() {
  const [livePrompt, setLivePrompt] = useState("");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetchBlogTableUsageLivePrompt()
      .then((payload) => {
        if (!cancelled) {
          setLivePrompt(payload.livePrompt);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLivePrompt("");
          setLoaded(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const label = !loaded
    ? "Table Usage"
    : livePrompt.trim()
      ? "Table Usage"
      : "No table usage rules yet.";

  return (
    <div className="flex h-8 items-center gap-2 px-2.5 sm:px-3">
      <p className="min-w-0 flex-1 truncate text-base font-medium text-white">{label}</p>
      <div className="flex h-8 w-8 shrink-0 items-center justify-center">
        <Button
          size="icon"
          icon={Download}
          variant="quiet"
          type="button"
          title="Download blog-table-usage.txt"
          aria-label="Download table usage rules"
          onClick={() => downloadBlogTableUsageTxt(livePrompt)}
        ></Button>
      </div>
    </div>
  );
}
