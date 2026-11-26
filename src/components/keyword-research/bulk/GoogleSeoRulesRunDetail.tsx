import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import {
  buildGoogleSeoOverviewText,
  buildGoogleSeoRulesDownloadText,
  fetchGoogleSeoArchive,
} from "@/lib/google-seo-updates/google-seo-live-prompt";
import { notify } from "@/lib/app-notifications";
import { NOTIFY_CSV_DOWNLOADED } from "@/lib/notify-messages";
import { Button } from "@/ui";

function downloadGoogleSeoRulesTxt(overview: string) {
  const content = buildGoogleSeoRulesDownloadText(overview);
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "google-seo-rules.txt";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  notify.success(NOTIFY_CSV_DOWNLOADED);
}

/** Standing Google SEO rules (always visible under Humanizer). */
export function GoogleSeoRulesRunDetail() {
  const [overview, setOverview] = useState("");

  useEffect(() => {
    let cancelled = false;
    void fetchGoogleSeoArchive().then((state) => {
      if (!cancelled) setOverview(buildGoogleSeoOverviewText(state.entries));
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const label = "Google SEO Rules";

  return (
    <div className="flex h-8 items-center gap-2 px-2.5 sm:px-3">
      <p className="min-w-0 flex-1 truncate text-base font-medium text-white">{label}</p>
      <div className="flex h-8 w-8 shrink-0 items-center justify-center">
        <Button
          size="icon"
          icon={Download}
          variant="quiet"
          type="button"
          title="Download google-seo-rules.txt"
          aria-label="Download Google SEO rules"
          onClick={() => downloadGoogleSeoRulesTxt(overview)}
        ></Button>
      </div>
    </div>
  );
}
