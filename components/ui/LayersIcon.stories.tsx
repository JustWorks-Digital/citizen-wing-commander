import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { LayersIcon } from "./LayersIcon";

const meta = {
  title: "UI/LayersIcon",
  component: LayersIcon,
  parameters: {
    docs: {
      description: {
        component: "Stacked layers glyph used for peel / explode height toggles.",
      },
    },
  },
} satisfies Meta<typeof LayersIcon>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  render: () => (
    <span className="inline-flex items-center gap-2 text-rsi-text-secondary">
      <LayersIcon className="size-4" />
      <LayersIcon />
    </span>
  ),
};
