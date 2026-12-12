import type { Meta, StoryObj } from "@storybook/react";
import { Play, Trash2 } from "lucide-react";
import { Button } from "@/ui/primitives/Button";
import { FilterRow } from "@/ui/patterns/FilterRow";

const meta: Meta<typeof Button> = {
  title: "Primitives/Button",
  component: Button,
  parameters: {
    docs: {
      description: {
        component:
          "Studio toolbar button (square h-8 grey wells). Busy keeps the idle label, disables, and breathes. Dashboard candy action pills live in Theme/Foundations.",
      },
    },
  },
};
export default meta;

type Story = StoryObj<typeof Button>;

const BREATHE_SLOT = "inline-flex h-8 shrink-0 animate-meta-opt-breathe";

/** Every variant and size, including a reserved slot and a busy control that keeps its label. */
export const AllStates: Story = {
  render: () => (
    <div className="flex flex-col gap-3">
      <FilterRow>
        <Button variant="tool">Update</Button>
        <Button variant="tool">Save New</Button>
        <span className={BREATHE_SLOT}>
          <Button variant="tool" disabled>
            Save New
          </Button>
        </span>
        <Button variant="danger">Clear Content</Button>
        <Button variant="danger" disabled>
          Disabled
        </Button>
        <Button variant="danger" reserved>
          Reserved
        </Button>
        <Button variant="tool">After reserved</Button>
        <Button variant="ready">Grid CSV: shutterspot-grid.csv</Button>
      </FilterRow>
      <FilterRow>
        <Button variant="tool" size="icon" icon={Trash2} aria-label="Clear" />
        <span className={BREATHE_SLOT}>
          <Button variant="tool" size="icon" icon={Play} aria-label="Run" disabled />
        </span>
        <Button variant="danger" size="icon" icon={Trash2} aria-label="Remove" />
        <Button variant="danger" icon={Trash2}>
          Clear temp (3)
        </Button>
      </FilterRow>
    </div>
  ),
};
