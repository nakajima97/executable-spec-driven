import { useQuery } from "@tanstack/react-query";
import { OrderList } from "../../presentational/OrderList";
import { fetchOrders } from "../../requests/fetchOrders";

export function OrderListContainer() {
  const { data } = useQuery({ queryKey: ["orders"], queryFn: fetchOrders });
  return <OrderList orders={data ?? []} />;
}
