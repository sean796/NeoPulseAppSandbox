import { useCallback, useEffect, useState } from "react";
import { fetchResidentialProxyStatus } from "@/lib/browser-automation-api";
import {
  SETTINGS_STUDIO_CODE_CLASS,
  SETTINGS_STUDIO_DESC_CLASS,
  SETTINGS_STUDIO_PANEL_CLASS,
  SETTINGS_STUDIO_PANEL_TITLE_CLASS,
  SETTINGS_STUDIO_ROW_CLASS,
  SETTINGS_STUDIO_SUBPANEL_CLASS,
} from "@/components/manager/settings/settings-studio-surfaces";
import { ActionButton } from "@/ui";
import { cn } from "@/lib/utils";

const TEST_STATES = ["Test connection", "Testing…"] as const;

export function ResidentialProxySettingsContent() {
  const [status, setStatus] = useState<{
    configured?: boolean;
    host?: string;
    port?: string;
    username?: string;
    ip?: string;
    error?: string;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [probing, setProbing] = useState(false);

  const loadStatus = useCallback(async (probe = false) => {
    if (probe) setProbing(true);
    else setLoading(true);
    try {
      const next = await fetchResidentialProxyStatus(probe);
      setStatus(next);
    } catch (error) {
      setStatus({
        configured: false,
        error: error instanceof Error ? error.message : "Could not load proxy status.",
      });
    } finally {
      setLoading(false);
      setProbing(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus(false);
  }, [loadStatus]);

  const configured = Boolean(status?.configured);

  return (
    <section className={SETTINGS_STUDIO_PANEL_CLASS} aria-label="Oxylabs residential proxy">
      <div className="flex h-8 shrink-0 items-center gap-2">
        <h2 className={SETTINGS_STUDIO_PANEL_TITLE_CLASS}>Oxylabs residential proxy</h2>
        <span
          className={cn(
            "ml-auto inline-flex h-8 shrink-0 items-center px-3 text-base font-medium",
            configured ? "bg-primary/15 text-primary" : "bg-black text-zinc-400",
          )}
        >
          {loading ? "Checking" : configured ? "Configured" : "Not configured"}
        </span>
      </div>
      <p className={SETTINGS_STUDIO_DESC_CLASS}>
        Credentials live in{" "}
        <code className={SETTINGS_STUDIO_CODE_CLASS}>.env.residential-proxy</code> on the browser
        worker.
      </p>

      <div className={SETTINGS_STUDIO_SUBPANEL_CLASS}>
        {loading ? (
          <p className="text-base text-zinc-400">Checking proxy configuration…</p>
        ) : null}
        {!loading && status ? (
          <div className="flex flex-col gap-1">
            {status.host ? (
              <div className={SETTINGS_STUDIO_ROW_CLASS}>
                <span className="shrink-0 text-base font-semibold uppercase tracking-wider text-white">
                  Host
                </span>
                <span className="min-w-0 flex-1 truncate text-right font-mono text-base tabular-nums text-white">
                  {status.host}:{status.port ?? "7777"}
                </span>
              </div>
            ) : null}
            {status.username ? (
              <div className={SETTINGS_STUDIO_ROW_CLASS}>
                <span className="shrink-0 text-base font-semibold uppercase tracking-wider text-white">
                  Username
                </span>
                <span className="min-w-0 flex-1 truncate text-right font-mono text-base text-white">
                  {status.username}
                </span>
              </div>
            ) : null}
            {status.ip ? (
              <div className={SETTINGS_STUDIO_ROW_CLASS}>
                <span className="shrink-0 text-base font-semibold uppercase tracking-wider text-white">
                  Probe IP
                </span>
                <span className="min-w-0 flex-1 truncate text-right font-mono text-base tabular-nums text-white">
                  {status.ip}
                </span>
              </div>
            ) : null}
            {status.error ? (
              <p className="min-h-6 text-base text-ui-danger-hover">{status.error}</p>
            ) : (
              <p className="min-h-6 text-base text-ui-danger-hover" aria-hidden>
                {" "}
              </p>
            )}
          </div>
        ) : null}

        <div className="flex items-center gap-2">
          <ActionButton
            variant="tool"
            states={TEST_STATES}
            state={probing ? "Testing…" : "Test connection"}
            disabled={loading || probing}
            onClick={() => void loadStatus(true)}
          />
        </div>
      </div>
    </section>
  );
}
