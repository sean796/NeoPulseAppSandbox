import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ApiKeyCopyButton } from "@/components/ApiKeyCopyButton";
import { maskStoredSecretForDisplay } from "@/lib/mask-stored-secret-display";
import {
  SETTINGS_STUDIO_DESC_CLASS,
  SETTINGS_STUDIO_SUBPANEL_CLASS,
} from "@/components/manager/settings/settings-studio-surfaces";
import { Field } from "@/ui";
import { cn } from "@/lib/utils";

const MASKED_WELL_CLASS = cn(
  "flex h-8 min-h-8 max-w-md flex-1 cursor-text items-center rounded-none border-0 bg-ui-field px-2 font-mono tracking-tight text-foreground shadow-none",
);

export type WorkspaceApiKeyRowProps = {
  id: string;
  title: string;
  description: ReactNode;
  value: string;
  placeholder: string;
  onChange: (next: string) => void;
  copyEmptyMessage: string;
  copyAriaLabel: string;
};

export function WorkspaceApiKeyRow({
  id,
  title,
  description,
  value,
  placeholder,
  onChange,
  copyEmptyMessage,
  copyAriaLabel,
}: WorkspaceApiKeyRowProps) {
  const [editing, setEditing] = useState(value.length === 0);
  const inputWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (value.length === 0) setEditing(true);
  }, [value]);

  const openEdit = useCallback(() => {
    setEditing(true);
    window.requestAnimationFrame(() => {
      const input = inputWrapRef.current?.querySelector("input");
      input?.focus();
      input?.select();
    });
  }, []);

  const showMasked = value.length > 0 && !editing;

  return (
    <div className={SETTINGS_STUDIO_SUBPANEL_CLASS}>
      <p className="font-semibold text-white">{title}</p>
      <div className={SETTINGS_STUDIO_DESC_CLASS}>{description}</div>

      <div className="flex items-center gap-2">
        {showMasked ? (
          <div
            role="button"
            tabIndex={0}
            className={MASKED_WELL_CLASS}
            id={`${id}-masked`}
            aria-label={`${title} saved key (click to edit)`}
            onClick={openEdit}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                openEdit();
              }
            }}
          >
            {maskStoredSecretForDisplay(value)}
          </div>
        ) : (
          <div ref={inputWrapRef} className="min-w-0 max-w-md flex-1">
            <Field
              placeholder={placeholder}
              id={id}
              type="text"
              size="url"
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onBlur={() => {
                if (value.length > 0) setEditing(false);
              }}
              aria-label={placeholder}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
        )}
        <ApiKeyCopyButton value={value} emptyMessage={copyEmptyMessage} aria-label={copyAriaLabel} />
      </div>
    </div>
  );
}
