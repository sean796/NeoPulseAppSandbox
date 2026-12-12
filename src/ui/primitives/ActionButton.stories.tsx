import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react";
import { expect, userEvent, within } from "@storybook/test";
import { Play } from "lucide-react";
import { ActionButton } from "@/ui/primitives/ActionButton";
import { Button } from "@/ui/primitives/Button";
import { Field } from "@/ui/primitives/Field";
import { FilterRow } from "@/ui/patterns/FilterRow";

const meta: Meta<typeof ActionButton> = {
  title: "Primitives/ActionButton",
  component: ActionButton,
  parameters: {
    docs: {
      description: {
        component:
          "Locked-width slot for a later idle verb after a run. Not a busy label cycle. While busy, keep the idle verb, disable, and breathe.",
      },
    },
  },
};
export default meta;

type Story = StoryObj<typeof ActionButton>;

const STATES = ["Generate", "Approve", "Publish"] as const;

function NextVerbRow() {
  const [index, setIndex] = useState(0);
  return (
    <FilterRow>
      <Field placeholder="Keyword" data-testid="left" />
      <ActionButton
        states={STATES}
        state={STATES[index]}
        variant="tool"
        icon={Play}
        onClick={() => setIndex((index + 1) % STATES.length)}
      />
      <Button data-testid="right">Neighbor</Button>
    </FilterRow>
  );
}

const box = (el: HTMLElement) => {
  const r = el.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
};

/** After a run, the next idle verb may appear in a pre-sized box. Neighbors must not move. */
export const NextVerbSlot: Story = {
  render: () => <NextVerbRow />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const action = () => canvas.getByRole("button", { name: /Generate|Approve|Publish/ });
    const left = canvas.getByTestId("left");
    const right = canvas.getByTestId("right");
    const before = { action: box(action()), left: box(left), right: box(right) };
    for (let i = 0; i < STATES.length; i += 1) {
      await userEvent.click(action());
      expect({ action: box(action()), left: box(left), right: box(right) }).toEqual(before);
    }
  },
};

/** Busy keeps Generate, disables, and breathes. */
export const BusyIdleLabel: Story = {
  render: () => (
    <FilterRow>
      <span className="inline-flex h-8 shrink-0 animate-meta-opt-breathe">
        <ActionButton
          states={STATES}
          state="Generate"
          variant="tool"
          icon={Play}
          disabled
          onClick={() => {}}
        />
      </span>
    </FilterRow>
  ),
};
