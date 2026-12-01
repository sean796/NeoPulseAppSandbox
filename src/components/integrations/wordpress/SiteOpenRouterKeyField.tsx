import React, { useEffect, useState } from "react";
import { Button, Field } from "@/ui";
import {
  TaskFormFlatField,
} from "@/components/manager/tasks/TaskFormLayout";
import {
  clearSiteOpenRouterKey,
  getSiteOpenRouterKeyStatus,
  saveSiteOpenRouterKey,
} from "@/lib/openrouter-site-keys-api";

type Props = {
  siteId: string;
};

export function SiteOpenRouterKeyField({ siteId }: Props) {
  const [draftKey, setDraftKey] = useState("");
  const [configured, setConfigured] = useState(false);
  const [keyHint, setKeyHint] = useState("");
  const [statusLine, setStatusLine] = useState("Loading OpenRouter key status…");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const id = siteId.trim();
    if (!id) {
      setConfigured(false);
      setKeyHint("");
      setStatusLine("Save the property before adding an OpenRouter key.");
      return;
    }
    setStatusLine("Loading OpenRouter key status…");
    void getSiteOpenRouterKeyStatus(id)
      .then((status) => {
        if (cancelled) return;
        setConfigured(Boolean(status.configured));
        setKeyHint(status.keyHint ?? "");
        setStatusLine(
          status.configured
            ? `Configured ${status.keyHint || ""}`.trim()
            : "No per-site OpenRouter key (uses Pulse 2026)",
        );
      })
      .catch((err) => {
        if (cancelled) return;
        setConfigured(false);
        setKeyHint("");
        setStatusLine(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [siteId]);

  const onSave = async () => {
    const id = siteId.trim();
    const key = draftKey.trim();
    if (!id || !key || busy) return;
    setBusy(true);
    setStatusLine("Verifying OpenRouter key…");
    try {
      const status = await saveSiteOpenRouterKey(id, key);
      setConfigured(Boolean(status.configured));
      setKeyHint(status.keyHint ?? "");
      setDraftKey("");
      setStatusLine(`Configured ${status.keyHint || ""}`.trim());
    } catch (err) {
      setStatusLine(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const onClear = async () => {
    const id = siteId.trim();
    if (!id || busy) return;
    setBusy(true);
    setStatusLine("Clearing OpenRouter key…");
    try {
      await clearSiteOpenRouterKey(id);
      setConfigured(false);
      setKeyHint("");
      setDraftKey("");
      setStatusLine("No per-site OpenRouter key (uses Pulse 2026)");
    } catch (err) {
      setStatusLine(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <TaskFormFlatField label="OpenRouter API key" className="sm:col-span-2">
      <div className="flex h-8 min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1">
          <Field
            type="password"
            value={draftKey}
            onChange={(e) => setDraftKey(e.target.value)}
            aria-label="OpenRouter API key"
            autoComplete="off"
            placeholder={configured && keyHint ? keyHint : "OpenRouter API key"}
            disabled={busy || !siteId.trim()}
          />
        </div>
        <Button
          type="button"
          disabled={busy || !siteId.trim() || !draftKey.trim()}
          onClick={() => void onSave()}
        >
          Save
        </Button>
        <Button
          type="button"
          variant="quiet"
          disabled={busy || !siteId.trim() || !configured}
          onClick={() => void onClear()}
        >
          Clear
        </Button>
      </div>
      <p className="mt-1 h-5 truncate text-base text-muted-foreground tabular-nums" title={statusLine}>
        {statusLine}
      </p>
    </TaskFormFlatField>
  );
}
