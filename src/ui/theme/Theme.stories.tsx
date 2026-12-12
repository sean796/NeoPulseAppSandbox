import type { Meta, StoryObj } from "@storybook/react";
import { Play } from "lucide-react";
import { Button } from "@/ui/primitives/Button";
import { ActionButton } from "@/ui/primitives/ActionButton";
import { Field } from "@/ui/primitives/Field";
import { Pill } from "@/ui/primitives/Pill";
import { FilterRow } from "@/ui/patterns/FilterRow";

const meta: Meta = { title: "Theme/Foundations" };
export default meta;

type Story = StoryObj;

const CARD_ACTION_PILL =
  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-ui-field pl-1 pr-2.5 text-base font-medium text-foreground transition-colors hover:bg-ui-field-hover disabled:opacity-50";
const CARD_ACTION_DISC = "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full";
const METRIC_PILL =
  "shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-base font-bold tabular-nums";
const BREATHE_SLOT = "inline-flex h-8 shrink-0 animate-meta-opt-breathe";

const ACCENTS = [
  { name: "Lime", hex: "#84bd00" },
  { name: "Cyan", hex: "#22d3ee" },
  { name: "Amber", hex: "#f59e0b" },
  { name: "Danger", hex: "#ef4444" },
] as const;

const NEXT_VERBS = ["Generate", "Approve", "Publish"] as const;

function ThemeBoard() {
  return (
    <div className="flex flex-col gap-6 text-base">
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-bold">Lato, 1rem floor</h2>
        <p className="text-base">
          Documented UI font is Lato. html is 18px, so text-base is 18px. text-xs and text-sm map to the same floor.
        </p>
        <p className="text-xs">text-xs specimen at the 1rem floor.</p>
        <p className="text-sm">text-sm specimen at the 1rem floor.</p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-bold">Accents</h2>
        <div className="flex flex-wrap items-center gap-3">
          {ACCENTS.map((accent) => (
            <span key={accent.name} className="inline-flex h-8 items-center gap-2">
              <span
                className="inline-flex h-6 w-6 shrink-0 rounded-full"
                style={{ background: accent.hex }}
                aria-hidden
              />
              <span className="text-base">
                {accent.name} {accent.hex}
              </span>
            </span>
          ))}
        </div>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-bold">Designer blacklist</h2>
        <p className="text-base">
          Forbidden: layout shift, spinners, busy label swaps, bright lime fill with black type.
        </p>
        <p className="text-base">
          Required: zero CLS on spaces, widgets, and transitions. Busy keeps the idle label, disables, and breathes.
          New buttons use the grey/candy scale.
        </p>
        <FilterRow>
          <Field placeholder="Keyword" />
          <Button variant="tool">Generate</Button>
          <span className={BREATHE_SLOT}>
            <Button variant="tool" disabled>
              Generate
            </Button>
          </span>
          <ActionButton
            states={NEXT_VERBS}
            state="Generate"
            variant="tool"
            icon={Play}
            disabled
            onClick={() => {}}
          />
        </FilterRow>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-bold">Studio mode</h2>
        <p className="text-base">Square h-8 grey wells, workspace pills, static busy label.</p>
        <FilterRow>
          <Pill label="Pages" active onClick={() => {}} />
          <Pill label="Posts" active={false} onClick={() => {}} />
          <Field placeholder="Keyword" />
          <Button variant="tool">Sync</Button>
          <span className={BREATHE_SLOT}>
            <Button variant="tool" icon={Play} disabled>
              Generate
            </Button>
          </span>
        </FilterRow>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-bold">Candy pills</h2>
        <p className="text-base">Dashboard cards: rounded-full grey actions, metric chips, accent discs.</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" className={CARD_ACTION_PILL}>
            <span className={CARD_ACTION_DISC} style={{ background: "rgba(132,189,0,0.15)", color: "#84bd00" }}>
              <Play className="h-3.5 w-3.5" aria-hidden />
            </span>
            Open report
          </button>
          <span className={`${BREATHE_SLOT} rounded-full`}>
            <button type="button" className={CARD_ACTION_PILL} disabled>
              <span className={CARD_ACTION_DISC} style={{ background: "rgba(132,189,0,0.15)", color: "#84bd00" }}>
                <Play className="h-3.5 w-3.5" aria-hidden />
              </span>
              Open report
            </button>
          </span>
          <span className={METRIC_PILL} style={{ background: "rgba(132,189,0,0.15)", color: "#84bd00" }}>
            +12%
          </span>
          <span
            className="shrink-0 rounded-full px-2.5 py-0.5 text-base font-medium"
            style={{ background: "rgba(245,158,11,0.15)", color: "#f59e0b" }}
          >
            Standard
          </span>
          <span
            className="shrink-0 rounded-full px-2.5 py-0.5 text-base font-medium"
            style={{ background: "rgba(14,165,233,0.15)", color: "#7dd3fc" }}
          >
            blinds
          </span>
          <span
            className="shrink-0 rounded-full px-2.5 py-0.5 text-base font-medium"
            style={{ background: "rgba(165,243,252,0.15)", color: "#a5f3fc" }}
          >
            Edmonton
          </span>
          <span
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
            style={{ background: "rgba(132,189,0,0.15)", color: "#84bd00" }}
          >
            <Play className="h-3.5 w-3.5" aria-hidden />
          </span>
          <span
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
            style={{ background: "rgba(34,211,238,0.15)", color: "#22d3ee" }}
          >
            <Play className="h-3.5 w-3.5" aria-hidden />
          </span>
          <span
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full"
            style={{ background: "rgba(245,158,11,0.15)", color: "#f59e0b" }}
          >
            <Play className="h-3.5 w-3.5" aria-hidden />
          </span>
        </div>
      </section>
    </div>
  );
}

export const Foundations: Story = { render: () => <ThemeBoard /> };
