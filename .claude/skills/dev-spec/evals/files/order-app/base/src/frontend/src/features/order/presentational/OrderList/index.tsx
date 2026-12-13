export type OrderListItem = {
  id: string;
  total: number;
  createdAt: string;
};

type Props = {
  orders: OrderListItem[];
};

export function OrderList({ orders }: Props) {
  if (orders.length === 0) {
    return <p>注文はありません</p>;
  }
  return (
    <ul className="divide-y">
      {orders.map((order) => (
        <li key={order.id} className="flex justify-between py-2">
          <span>{new Date(order.createdAt).toLocaleDateString("ja-JP")}</span>
          <span>{order.total.toLocaleString("ja-JP")} 円</span>
        </li>
      ))}
    </ul>
  );
}
