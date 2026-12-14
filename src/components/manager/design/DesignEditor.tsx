import { cn } from "@/lib/utils";
import {
  DESIGN_COLOR_CONTROLS,
  DESIGN_RADIUS_MAX,
  DESIGN_RADIUS_MIN,
  DESIGN_TAB_CONTROLS,
  isDesignColor,
  type DesignColorKey,
  type DesignDocument,
  type DesignTabKey,
} from "@/lib/design-surface/design-surface-catalog";
import {
  DESIGN_PRESETS,
  applyDesignPresetPatch,
  detectMatchingPresetSlug,
} from "@/lib/design-surface/design-surface-presets";
import { DesignFontPicker } from "@/components/manager/design/DesignFontPicker";

const COLOUR_LABELS = Object.fromEntries(DESIGN_COLOR_CONTROLS.map((c) => [c.key, c.label])) as Record<
  DesignColorKey,
  string
>;

const COLOUR_GROUPS: { title: string; keys: readonly DesignColorKey[] }[] = [
  { title: "Brand", keys: ["topBarBg", "topBarInk", "primaryInk", "accentPrimary", "accentSecondary"] },
  { title: "Surfaces", keys: ["canvasBg", "cardBg", "border", "gridline", "tableStripe", "tableHeaderPill"] },
  { title: "Text and data", keys: ["mutedText", "dashedSeries"] },
  { title: "Status", keys: ["positive", "negative", "statusImproving", "statusWarming", "statusNeutral", "statusDeclining"] },
  {
    title: "App screens",
    keys: [
      "appChromeBg",
      "appSurfaceBg",
      "appPanelBg",
      "appPanelHoverBg",
      "appAccent",
      "appDataAccent",
      "appWarning",
      "appDanger",
      "fieldBg",
      "sectionNews",
      "sectionHighlights",
      "sectionImmediate",
    ],
  },
];

const RADIUS_PRESETS = [0, 2, 4, 8, 12, 16, 24] as const;

const WELL = "flex flex-col gap-3 bg-zinc-900 p-3";
const FIELD =
  "h-8 min-w-0 rounded-none border-0 bg-black px-2 text-base text-zinc-100 placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 disabled:opacity-60";

/** Pill for the on and off report tab flags. Active reads as a light chip on the dark page. */
const PILL_ON = "bg-zinc-800 text-zinc-100";
const PILL_OFF = "bg-black text-zinc-500 hover:text-zinc-300";

export type DesignEditorProps = {
  value: DesignDocument;
  onChange: (next: DesignDocument) => void;
  disabled?: boolean;
};

/** Edits every catalog control. Parent owns the draft and decides when to save. */
export function DesignEditor({ value, onChange, disabled = false }: DesignEditorProps) {
  const setColor = (key: DesignColorKey, color: string) =>
    onChange({ ...value, color: { ...value.color, [key]: color } });
  const setRadius = (raw: string) => {
    const n = Number(raw);
    if (raw.trim() === "" || !Number.isInteger(n)) return;
    onChange({ ...value, shape: { ...value.shape, radius: n } });
  };
  const setTab = (key: DesignTabKey, shown: boolean) =>
    onChange({ ...value, visibility: { ...value.visibility, [key]: shown } });
  const setFont = (fontFamily: string) => onChange({ ...value, type: { ...value.type, fontFamily } });
  const setHeadingFont = (headingFontFamily: string) =>
    onChange({ ...value, type: { ...value.type, headingFontFamily } });
  const activePresetSlug = detectMatchingPresetSlug(value);

  return (
    <div className="flex flex-col gap-3">
      <section className={WELL}>
        <h3 className="text-base font-semibold text-zinc-100">Themes</h3>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {DESIGN_PRESETS.map((preset) => {
            const active = activePresetSlug === preset.slug;
            const canvas = preset.patch.color?.canvasBg ?? "#FFFFFF";
            const card = preset.patch.color?.cardBg ?? "#FFFFFF";
            const accent = preset.patch.color?.accentPrimary ?? "#84BD00";
            return (
              <button
                key={preset.slug}
                type="button"
                title={preset.description}
                aria-pressed={active}
                disabled={disabled}
                onClick={() => onChange(applyDesignPresetPatch(value, preset.patch))}
                className={cn(
                  "flex h-9 min-w-0 items-center gap-2 px-2.5 text-left text-base font-medium transition-colors disabled:opacity-60",
                  active ? PILL_ON : PILL_OFF,
                )}
              >
                <span aria-hidden className="flex shrink-0 items-center gap-0.5">
                  <span className="size-3 ring-1 ring-inset ring-white/25" style={{ background: canvas }} />
                  <span className="size-3 ring-1 ring-inset ring-white/25" style={{ background: card }} />
                  <span className="size-3 ring-1 ring-inset ring-white/25" style={{ background: accent }} />
                </span>
                <span className="min-w-0 truncate">{preset.name}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className={WELL}>
        <h3 className="text-base font-semibold text-zinc-100">Colours</h3>
        <div className="grid grid-cols-1 gap-4">
          {COLOUR_GROUPS.map((group) => (
            <div key={group.title} className="flex min-w-0 flex-col gap-1">
              <span className="text-base font-medium text-zinc-500">{group.title}</span>
              {group.keys.map((key) => {
                const current = value.color[key];
                const valid = isDesignColor(current);
                return (
                  <div
                    key={key}
                    className={cn(
                      "grid h-10 grid-cols-[1.75rem_minmax(0,1fr)_minmax(8rem,13.5rem)] items-center gap-3 bg-black px-2",
                      !valid && "ring-2 ring-red-500",
                    )}
                  >
                    <span
                      aria-hidden
                      className="size-7 shrink-0 ring-1 ring-inset ring-white/25"
                      style={{ background: valid ? current : "transparent" }}
                    />
                    <span className="min-w-0 truncate text-base text-zinc-300">{COLOUR_LABELS[key]}</span>
                    <input
                      type="text"
                      aria-label={`${COLOUR_LABELS[key]} colour`}
                      aria-invalid={!valid}
                      value={current}
                      disabled={disabled}
                      onChange={(e) => setColor(key, e.target.value)}
                      className="h-8 w-full min-w-0 bg-transparent text-right font-mono text-base text-zinc-100 tabular-nums focus-visible:outline-none disabled:opacity-60"
                    />
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </section>

      <section className={cn(WELL, "gap-3")}>
        <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-start gap-3">
          <span className="pt-1 text-base font-medium text-zinc-400">Shape</span>
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            {RADIUS_PRESETS.map((px) => (
              <button
                key={px}
                type="button"
                aria-pressed={value.shape.radius === px}
                disabled={disabled}
                onClick={() => onChange({ ...value, shape: { ...value.shape, radius: px } })}
                className={cn(
                  "inline-flex h-8 w-10 shrink-0 items-center justify-center text-base font-medium tabular-nums transition-colors disabled:opacity-60",
                  value.shape.radius === px ? PILL_ON : PILL_OFF,
                )}
              >
                {px}
              </button>
            ))}
            <input
              type="number"
              min={DESIGN_RADIUS_MIN}
              max={DESIGN_RADIUS_MAX}
              step={1}
              aria-label="Corner radius in pixels"
              value={value.shape.radius}
              disabled={disabled}
              onChange={(e) => setRadius(e.target.value)}
              className={cn(FIELD, "ml-1 w-16 shrink-0 tabular-nums")}
            />
            <span className="shrink-0 text-base text-zinc-500">px</span>
          </div>
        </div>

        <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-3">
          <span className="text-base font-medium text-zinc-400">Body</span>
          <DesignFontPicker label="Body font" value={value.type.fontFamily} onChange={setFont} disabled={disabled} />
        </div>

        <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-3">
          <span className="text-base font-medium text-zinc-400">Heading</span>
          <DesignFontPicker
            label="Heading font"
            value={value.type.headingFontFamily}
            onChange={setHeadingFont}
            disabled={disabled}
            allowInherit
          />
        </div>

        <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-start gap-3">
          <span className="pt-1 text-base font-medium text-zinc-400">Tabs</span>
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            {DESIGN_TAB_CONTROLS.map(({ key, label }) => {
              const shown = value.visibility[key];
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={shown}
                  disabled={disabled}
                  onClick={() => setTab(key, !shown)}
                  className={cn(
                    "inline-flex h-8 shrink-0 items-center px-3 text-base font-medium transition-colors disabled:opacity-60",
                    shown ? PILL_ON : PILL_OFF,
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
