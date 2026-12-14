export type PaymentStatus = "paid" | "unpaid" | "failed";

export type OrderListItem = {
  id: string;
  total: number;
  createdAt: string;
  paymentStatus: PaymentStatus;
};

type Props = {
  orders: OrderListItem[];
};

const paymentLabel: Record<PaymentStatus, { text: string; className: string }> = {
  paid: { text: "支払い済み", className: "bg-gray-100 text-gray-700" },
  unpaid: { text: "未払い", className: "bg-yellow-100 text-yellow-800" },
  failed: { text: "支払い失敗", className: "bg-red-100 text-red-700" },
};

export function OrderList({ orders }: Props) {
  if (orders.length === 0) {
    return <p>注文はありません</p>;
  }
  return (
    <ul className="divide-y">
      {orders.map((order) => {
        const label = paymentLabel[order.paymentStatus];
        return (
          <li key={order.id} className="flex items-center justify-between gap-4 py-2">
            <span>{new Date(order.createdAt).toLocaleDateString("ja-JP")}</span>
            <span>{order.total.toLocaleString("ja-JP")} 円</span>
            <span className={`rounded px-2 text-sm ${label.className}`}>{label.text}</span>
          </li>
        );
      })}
    </ul>
  );
}
