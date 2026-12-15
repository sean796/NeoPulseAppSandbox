import React from "react";
import { CHAT_ACCENT_OPTIONS } from "@/lib/chat-preferences-presets";
import type { ChatLayoutMode, ChatUserPreferences } from "@/lib/chat-preferences-types";
import { cn } from "@/lib/utils";
import { Button, CheckField } from "@/ui";

type Props = {
  draft: ChatUserPreferences;
  onChange: (patch: Partial<ChatUserPreferences["appearance"]>) => void;
};

function ToggleRow({
  label,
  checked,
  onChecked,
}: {
  label: string;
  checked: boolean;
  onChecked: (v: boolean) => void;
}): React.ReactElement {
  return (
    <CheckField label={label} checked={checked} onCheckedChange={onChecked} />
  );
}

export function ChatPrefsAppearanceSection({ draft, onChange }: Props): React.ReactElement {
  const { appearance } = draft;

  const setSidebar = (key: keyof typeof appearance.sidebarSections, value: boolean) => {
    onChange({
      sidebarSections: { ...appearance.sidebarSections, [key]: value },
    });
  };

  const setLayoutMode = (mode: ChatLayoutMode) => {
    if (mode === "minimal") {
      onChange({
        layoutMode: "minimal",
        zoneThemes: { left: "slack", main: "slack", right: "slack" },
        headingTheme: "slack",
      });
    } else {
      onChange({ layoutMode: "default" });
    }
  };

  return (
    <section className="space-y-4">
      <h3 className="text-base font-semibold">Layout</h3>
      <div className="space-y-2">
        <p className="text-base text-muted-foreground">Layout mode</p>
        <div className="flex gap-2">
          {(["default", "minimal"] as const).map((mode) => (
            <Button
              key={mode}
              aria-pressed={appearance.layoutMode === mode}
              className={cn(appearance.layoutMode === mode && "bg-ui-field-hover font-semibold text-primary")}
              onClick={() => setLayoutMode(mode)}
            >
              {mode === "default" ? "Default" : "Minimal"}
            </Button>
          ))}
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-base text-muted-foreground">Accent</p>
        <div className="flex flex-wrap gap-2">
          {CHAT_ACCENT_OPTIONS.map((accent) => (
            <Button
              key={accent.id}
              aria-label={accent.label}
              aria-pressed={appearance.accentPreset === accent.id}
              className={cn(
                "gap-2",
                appearance.accentPreset === accent.id && "bg-ui-field-hover font-semibold text-primary",
              )}
              onClick={() => onChange({ accentPreset: accent.id })}
            >
              <span
                className="h-3 w-3 shrink-0 rounded-full"
                style={{ backgroundColor: accent.color }}
                aria-hidden
              />
              {accent.label}
            </Button>
          ))}
        </div>
      </div>
      <div className="flex gap-2">
        {(["comfortable", "compact"] as const).map((density) => (
          <Button
            key={density}
            aria-pressed={appearance.density === density}
            className={cn(appearance.density === density && "bg-ui-field-hover font-semibold text-primary")}
            onClick={() => onChange({ density })}
          >
            {density}
          </Button>
        ))}
      </div>
      <div className="flex gap-2">
        {(["default", "large"] as const).map((scale) => (
          <Button
            key={scale}
            aria-pressed={appearance.fontScale === scale}
            className={cn(appearance.fontScale === scale && "bg-ui-field-hover font-semibold text-primary")}
            onClick={() => onChange({ fontScale: scale })}
          >
            {scale === "default" ? "Default" : "Large"}
          </Button>
        ))}
      </div>
      <div className="space-y-1">
        <p className="text-base text-muted-foreground">Sidebar sections</p>
        <ToggleRow label="Channels" checked={appearance.sidebarSections.channels} onChecked={(v) => setSidebar("channels", v)} />
        <ToggleRow label="DMs" checked={appearance.sidebarSections.dms} onChecked={(v) => setSidebar("dms", v)} />
        <ToggleRow label="Mentions" checked={appearance.sidebarSections.mentions} onChecked={(v) => setSidebar("mentions", v)} />
      </div>
    </section>
  );
}
