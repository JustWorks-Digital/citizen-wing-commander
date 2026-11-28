import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { AppShell } from "./AppShell";

const meta = {
  title: "Layout/AppShell",
  component: AppShell,
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "App chrome with Citizen Commander sci-fi emblem (`/brand/site-logo.png`) and parallelogram primary nav buttons — no separate title text.",
      },
    },
  },
} satisfies Meta<typeof AppShell>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    activeNav: "sessions",
    children: (
      <p className="text-sm text-rsi-text-secondary">Trip content</p>
    ),
  },
};

export const MissionsNav: Story = {
  args: {
    activeNav: "missions",
    children: (
      <p className="text-sm text-rsi-text-secondary">Catalog content</p>
    ),
  },
};

export const CaptureNav: Story = {
  args: {
    activeNav: "capture",
    children: (
      <p className="text-sm text-rsi-text-secondary">Capture uploads</p>
    ),
  },
};

export const MarketingNav: Story = {
  args: {
    activeNav: "marketing",
    children: (
      <p className="text-sm text-rsi-text-secondary">Marketing overlays</p>
    ),
  },
};
