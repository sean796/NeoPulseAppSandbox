import { useCallback, useEffect, useRef, useState } from "react";
import { ApiKeyCopyButton } from "@/components/ApiKeyCopyButton";
import {
  SETTINGS_STUDIO_DESC_CLASS,
  SETTINGS_STUDIO_SUBPANEL_CLASS,
} from "@/components/manager/settings/settings-studio-surfaces";
import { maskStoredSecretForDisplay } from "@/lib/mask-stored-secret-display";
import {
  loadAgentMailApiKey,
  loadAgentMailInbox,
  saveAgentMailApiKey,
  saveAgentMailInbox,
} from "@/lib/api";
import { Field } from "@/ui";
import { cn } from "@/lib/utils";

const MASKED_WELL_CLASS = cn(
  "flex h-8 min-h-8 max-w-md flex-1 cursor-text items-center rounded-none border-0 bg-ui-field px-2 font-mono tracking-tight text-foreground shadow-none",
);

export function AgentMailApiKeyContent({ onStored }: { onStored?: () => void }) {
  const [inbox, setInbox] = useState(() => loadAgentMailInbox());
  const [apiKey, setApiKey] = useState(() => loadAgentMailApiKey());
  const [editingKey, setEditingKey] = useState(() => loadAgentMailApiKey().length === 0);
  const inputWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sync = () => {
      const nextKey = loadAgentMailApiKey();
      setApiKey(nextKey);
      setInbox(loadAgentMailInbox());
      if (nextKey.length === 0) setEditingKey(true);
    };
    sync();
    window.addEventListener("neo-pulse-runtime-keys-hydrated", sync);
    return () => window.removeEventListener("neo-pulse-runtime-keys-hydrated", sync);
  }, []);

  useEffect(() => {
    if (apiKey.length === 0) setEditingKey(true);
  }, [apiKey]);

  const handleKeyChange = useCallback(
    (next: string) => {
      setApiKey(next);
      saveAgentMailApiKey(next);
      onStored?.();
    },
    [onStored],
  );

  const handleInboxChange = useCallback(
    (next: string) => {
      setInbox(next);
      saveAgentMailInbox(next);
      onStored?.();
    },
    [onStored],
  );

  const openEdit = useCallback(() => {
    setEditingKey(true);
    window.requestAnimationFrame(() => {
      const input = inputWrapRef.current?.querySelector("input");
      input?.focus();
      input?.select();
    });
  }, []);

  const showMasked = apiKey.length > 0 && !editingKey;

  return (
    <div className={SETTINGS_STUDIO_SUBPANEL_CLASS}>
      <p className="font-semibold text-white">AgentMail</p>
      <div className={SETTINGS_STUDIO_DESC_CLASS}>
        Automation and team email delivery. Keys from{" "}
        <a
          href="https://agentmail.io"
          target="_blank"
          rel="noopener noreferrer"
          className="text-primary underline-offset-2 hover:underline"
        >
          agentmail.io
        </a>
        .
      </div>

      <div className="flex items-center gap-2">
        {showMasked ? (
          <div
            role="button"
            tabIndex={0}
            className={MASKED_WELL_CLASS}
            id="agentmail-apiKey-masked"
            aria-label="AgentMail saved key (click to edit)"
            onClick={openEdit}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                openEdit();
              }
            }}
          >
            {maskStoredSecretForDisplay(apiKey)}
          </div>
        ) : (
          <div ref={inputWrapRef} className="min-w-0 max-w-md flex-1">
            <Field
              id="agentmail-apiKey"
              type="text"
              size="url"
              value={apiKey}
              onChange={(e) => handleKeyChange(e.target.value)}
              onBlur={() => {
                if (apiKey.length > 0) setEditingKey(false);
              }}
              placeholder="AgentMail API key"
              aria-label="AgentMail API key"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
        )}
        <ApiKeyCopyButton
          value={apiKey}
          emptyMessage="Enter an AgentMail API key to copy."
          aria-label="Copy AgentMail API key"
        />
      </div>

      <div className="flex items-center gap-2">
        <div className="min-w-0 max-w-md flex-1">
          <Field
            id="agentmail-inbox"
            type="email"
            size="url"
            value={inbox}
            onChange={(e) => handleInboxChange(e.target.value)}
            aria-label="AgentMail inbox email"
            autoComplete="off"
            placeholder="neo-pulse@agentmail.to"
          />
        </div>
        <ApiKeyCopyButton
          value={inbox}
          emptyMessage="Enter an AgentMail inbox to copy."
          aria-label="Copy AgentMail inbox email"
        />
      </div>
    </div>
  );
}
