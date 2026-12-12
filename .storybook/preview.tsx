import type { Preview } from "@storybook/react";
import "../src/index.css";

const LATO = '"Lato", ui-sans-serif, system-ui, sans-serif';

const preview: Preview = {
  parameters: {
    layout: "padded",
    backgrounds: {
      default: "app",
      values: [{ name: "app", value: "#09090b" }],
    },
  },
  decorators: [
    (Story) => (
      <div className="font-sans text-base text-foreground" style={{ fontFamily: LATO }}>
        <Story />
      </div>
    ),
  ],
};

export default preview;
