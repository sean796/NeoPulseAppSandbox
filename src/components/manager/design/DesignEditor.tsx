import { cn } from "@/lib/utils";
import {
  DESIGN_COLOR_CONTROLS,
  DESIGN_FONT_CONTROLS,
  DESIGN_RADIUS_MAX,
  DESIGN_RADIUS_MIN,
  DESIGN_TAB_CONTROLS,
  isDesignColor,
  type DesignColorKey,
  type DesignDocument,
  type DesignFontKey,
  type DesignTabKey,
} from "@/lib/design-surface/design-surface-catalog";

const COLOUR_LABELS = Object.fromEntries(DESIGN_COLOR_CONTROLS.map((c) => [c.key, c.label])) as Record<
  DesignColorKey,
  string
>;

const COLOUR_GROUPS: { title: string; keys: readonly DesignColorKey[] }[] = [
  { title: "Brand", keys: ["topBarBg", "topBarInk", "primaryInk", "accentPrimary", "accentSecondary"] },
  { title: "Surfaces", keys: ["canvasBg", "cardBg", "border", "gridline", "tableStripe", "tableHeaderPill"] },
  { title: "Text and data", keys: ["mutedText", "dashedSeries"] },
  { title: "Status", keys: ["positive", "negative"] },
];

const RADIUS_PRESETS = [0, 2, 4, 8, 12, 16, 24] as const;

const CARD = "flex flex-col gap-4 rounded-xl bg-zinc-900/50 p-5";
const FIELD = "min-w-0 rounded-md bg-zinc-950 text-base text-zinc-100 placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 disabled:opacity-60";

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
  const setFont = (fontFamily: DesignFontKey) =>
    onChange({ ...value, type: { ...value.type, fontFamily } });

  return (
    <div className="flex flex-col gap-6">
      <section className={CARD}>
        <h3 className="text-xl font-semibold tracking-tight text-zinc-100">Colours</h3>
        <div className="grid gap-6 md:grid-cols-2">
          {COLOUR_GROUPS.map((group) => (
            <div key={group.title} className="flex flex-col gap-2">
              <span className="text-base font-medium text-zinc-500">{group.title}</span>
              {group.keys.map((key) => {
                const current = value.color[key];
                const valid = isDesignColor(current);
                return (
                  <div
                    key={key}
                    className={cn(
                      "flex items-center gap-3 rounded-md bg-zinc-950 px-3 py-2",
                      !valid && "ring-2 ring-red-500",
                    )}
                  >
                    <span
                      aria-hidden
                      className="size-6 shrink-0 rounded-md"
                      style={{ background: valid ? current : "transparent" }}
                    />
                    <span className="w-36 shrink-0 truncate text-base text-zinc-400">{COLOUR_LABELS[key]}</span>
                    <input
                      type="text"
                      aria-label={`${COLOUR_LABELS[key]} colour`}
                      aria-invalid={!valid}
                      value={current}
                      disabled={disabled}
                      onChange={(e) => setColor(key, e.target.value)}
                      className="min-w-0 flex-1 bg-transparent text-base text-zinc-100 tabular-nums focus-visible:outline-none disabled:opacity-60"
                    />
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </section>

      <section className={CARD}>
        <h3 className="text-xl font-semibold tracking-tight text-zinc-100">Shape</h3>
        <div className="flex flex-wrap items-center gap-2">
          {RADIUS_PRESETS.map((px) => (
            <button
              key={px}
              type="button"
              aria-pressed={value.shape.radius === px}
              disabled={disabled}
              onClick={() => onChange({ ...value, shape: { ...value.shape, radius: px } })}
              className={cn(
                "inline-flex h-8 w-12 items-center justify-center rounded-md px-2.5 text-base font-medium tabular-nums transition-colors disabled:opacity-60",
                value.shape.radius === px ? PILL_ON : PILL_OFF,
              )}
            >
              {px}
            </button>
          ))}
          <div className="ml-2 flex items-center gap-2">
            <input
              type="number"
              min={DESIGN_RADIUS_MIN}
              max={DESIGN_RADIUS_MAX}
              step={1}
              aria-label="Corner radius in pixels"
              value={value.shape.radius}
              disabled={disabled}
              onChange={(e) => setRadius(e.target.value)}
              className={cn(FIELD, "h-8 w-20 px-2.5 tabular-nums")}
            />
            <span className="text-base text-zinc-500">px corner radius</span>
          </div>
        </div>
      </section>

      <section className={CARD}>
        <h3 className="text-xl font-semibold tracking-tight text-zinc-100">Type</h3>
        <div className="flex flex-wrap gap-2">
          {DESIGN_FONT_CONTROLS.map(({ key, label }) => {
            const selected = value.type.fontFamily === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={selected}
                disabled={disabled}
                onClick={() => setFont(key)}
                className={cn(
                  "inline-flex h-8 w-28 items-center justify-center rounded-md px-3 text-base font-medium transition-colors disabled:opacity-60",
                  selected ? PILL_ON : PILL_OFF,
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      </section>

      <section className={CARD}>
        <h3 className="text-xl font-semibold tracking-tight text-zinc-100">Report tabs</h3>
        <div className="flex flex-wrap gap-2">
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
                  "inline-flex h-8 items-center rounded-md px-3 text-base font-medium transition-colors disabled:opacity-60",
                  shown ? PILL_ON : PILL_OFF,
                )}
              >
                {label}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
