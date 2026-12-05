import { useState, useEffect, useRef } from "react";

import { ActionButton, FileInput, RowButton, Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/ui";
import { BarChart3, ChevronRight, Upload, CheckCircle } from "lucide-react";
import { notify, notifyHeaderError } from "@/lib/app-notifications";
import { BACKEND_API_BASE as MCP_DERIVED_BACKEND } from "@/lib/wordpress-api/connection";
import { neoPulseApiHeaders } from "@/lib/neo-pulse-api-headers";
import {
  SETTINGS_STUDIO_CODE_CLASS,
  SETTINGS_STUDIO_DESC_CLASS,
  SETTINGS_STUDIO_PANEL_TITLE_CLASS,
  SETTINGS_STUDIO_SUBPANEL_CLASS,
} from "@/components/manager/settings/settings-studio-surfaces";

const BACKEND_API_BASE =
  (typeof import.meta.env.VITE_BACKEND_API_BASE === "string" ? import.meta.env.VITE_BACKEND_API_BASE : "").trim() ||
  MCP_DERIVED_BACKEND ||
  "";

const REPLACE_STATES = ["Replace", "Uploading"] as const;
const UPLOAD_STATES = ["Upload service account file", "Uploading"] as const;

export function GoogleAnalyticsSettingsContent() {
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [savedEmail, setSavedEmail] = useState<string | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchStatus = async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch(`${BACKEND_API_BASE}/api/ga/credentials-status`, { headers: neoPulseApiHeaders() });
      const data = await res.json().catch(() => ({}));
      setSavedEmail(data?.configured ? data?.client_email ?? "Saved" : null);
    } catch {
      setSavedEmail(null);
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setIsUploading(true);
    try {
      const text = await file.text();
      const response = await fetch(`${BACKEND_API_BASE}/api/ga/test-and-save`, {
        method: "POST",
        headers: neoPulseApiHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ serviceAccountJson: text }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.ok) {
        setSavedEmail(data?.client_email ?? "Saved");
        notify.success(data?.message ?? "Credentials saved.");
      } else {
        notify.error(data?.error ?? `Failed (${response.status}).`);
      }
    } catch (err) {
      notifyHeaderError("Upload failed", err);
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex h-8 items-center gap-2">
        <BarChart3 className="h-5 w-5 text-primary" aria-hidden />
        <h3 id="ga4-heading" className={SETTINGS_STUDIO_PANEL_TITLE_CLASS}>
          Google Analytics 4
        </h3>
      </div>
      <p className={SETTINGS_STUDIO_DESC_CLASS}>
        Upload the service account JSON once. Set the numeric GA4 Property ID per site in Properties → Edit site, then
        Test GA on the site tile.
      </p>
      {savedEmail ? (
        <p className="min-h-6 text-base text-amber-300">
          API access uses the service account{" "}
          <code className={SETTINGS_STUDIO_CODE_CLASS}>{savedEmail}</code>, not your personal Google login. In GA4,
          Admin → Property access management → Add users → paste that email → Viewer.
        </p>
      ) : (
        <p className="min-h-6 text-base text-amber-300" aria-hidden>
          {" "}
        </p>
      )}

      <div className={SETTINGS_STUDIO_SUBPANEL_CLASS}>
        <FileInput ref={fileInputRef} accept=".json,application/json" onChange={handleFileChange} />
        {loadingStatus ? (
          <p className="flex h-8 items-center text-base text-zinc-400">Checking</p>
        ) : savedEmail ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-8 items-center gap-1.5 bg-ui-field px-3 text-base text-white">
              <CheckCircle className="h-4 w-4 shrink-0 text-primary" />
              <span>
                Credentials saved: <code className={SETTINGS_STUDIO_CODE_CLASS}>{savedEmail}</code>
              </span>
            </span>
            <ActionButton
              variant="tool"
              icon={Upload}
              states={REPLACE_STATES}
              state={isUploading ? "Uploading" : "Replace"}
              disabled={isUploading}
              onClick={() => fileInputRef.current?.click()}
            />
          </div>
        ) : (
          <ActionButton
            icon={Upload}
            states={UPLOAD_STATES}
            state={isUploading ? "Uploading" : "Upload service account file"}
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
          />
        )}
        <p className={SETTINGS_STUDIO_DESC_CLASS}>
          Upload the JSON key file from Google Cloud (Credentials → Service account → Keys → Add key → JSON). On
          neodigital.ca it is stored on the WordPress server via the neo-pulse-app plugin.
        </p>
      </div>

      <Collapsible open={instructionsOpen} onOpenChange={setInstructionsOpen} className="bg-black">
        <CollapsibleTrigger asChild>
          <RowButton type="button">
            <ChevronRight
              className={`h-4 w-4 shrink-0 transition-transform ${instructionsOpen ? "rotate-90" : ""}`}
            />
            Setup instructions (Google Cloud, GA4, neodigital.ca)
          </RowButton>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="space-y-3 px-3 pb-3 pt-3 text-base text-white">
            <div>
              <span className="font-semibold text-white">1. Google Cloud</span>
              <span className="text-zinc-400"> - Open </span>
              <a
                href="https://console.cloud.google.com/apis/library"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-primary underline hover:opacity-90"
              >
                API Library
              </a>
              <span className="text-zinc-400">
                , search for <strong className="text-white">Google Analytics Data API</strong>, open it and click{" "}
                <strong className="text-white">Enable</strong>.
              </span>
            </div>
            <div>
              <span className="font-semibold text-white">2. Service account</span>
              <span className="text-zinc-400"> - Go to </span>
              <a
                href="https://console.cloud.google.com/apis/credentials"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-primary underline hover:opacity-90"
              >
                Credentials
              </a>
              <span className="text-zinc-400">
                {" "}
                → Create credentials → Service account (or reuse your GSC one). Open it → Keys → Add key → JSON.
                Download and keep the file safe.
              </span>
            </div>
            <div>
              <span className="font-semibold text-white">3. GA4 property access</span>
              <span className="text-zinc-400"> - In </span>
              <a
                href="https://analytics.google.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-primary underline hover:opacity-90"
              >
                Google Analytics
              </a>
              <span className="text-zinc-400">
                {" "}
                select your GA4 property → Admin (gear) → Property access management → Add users. Enter the service
                account{" "}
              </span>
              <code className={SETTINGS_STUDIO_CODE_CLASS}>client_email</code>
              <span className="text-zinc-400">
                {" "}
                from the JSON. Role: <strong className="text-white">Viewer</strong>. Save.
              </span>
            </div>
            <div>
              <span className="font-semibold text-white">4. Property ID per site</span>
              <span className="text-zinc-400">
                {" "}
                - In GA4: Admin → Property settings. Copy the numeric <strong className="text-white">Property ID</strong>
                . When adding or editing a WordPress site, paste it in the{" "}
                <strong className="text-white">GA4 Property ID</strong> field for that site.
              </span>
            </div>
            <div>
              <span className="font-semibold text-white">5. neodigital.ca (production)</span>
              <span className="text-zinc-400"> - Upload the JSON here in Settings, or set </span>
              <code className={SETTINGS_STUDIO_CODE_CLASS}>NEO_PULSE_APP_GA_SERVICE_ACCOUNT_JSON</code>
              <span className="text-zinc-400"> in wp-config or </span>
              <code className={SETTINGS_STUDIO_CODE_CLASS}>neo-pulse-app-secrets.php</code>
              <span className="text-zinc-400"> on the WordPress host.</span>
            </div>
            <div>
              <span className="font-semibold text-white">6. Test</span>
              <span className="text-zinc-400">
                {" "}
                - On each WordPress site tile, click <strong className="text-white">Test GA</strong>. It uses that
                site&apos;s GA4 Property ID (set in Edit site).
              </span>
            </div>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
