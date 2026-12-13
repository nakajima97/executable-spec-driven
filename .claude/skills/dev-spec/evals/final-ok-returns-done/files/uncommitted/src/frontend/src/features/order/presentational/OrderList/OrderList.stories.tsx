import type { Meta, StoryObj } from "@storybook/react";
import { OrderList } from ".";

const meta = {
  title: "order/OrderList",
  component: OrderList,
} satisfies Meta<typeof OrderList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MixedPaymentStatus: Story = {
  args: {
    orders: [
      { id: "o3", total: 4800, createdAt: "2026-03-01T10:00:00Z", paymentStatus: "failed" },
      { id: "o2", total: 3200, createdAt: "2026-02-01T10:00:00Z", paymentStatus: "unpaid" },
      { id: "o1", total: 1500, createdAt: "2026-01-01T10:00:00Z", paymentStatus: "paid" },
    ],
  },
};

export const Empty: Story = {
  args: { orders: [] },
};
