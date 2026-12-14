const CANCELABLE_MS = 7 * 24 * 60 * 60 * 1000;

export function getNextStatus(order) {
  if (order.status === "paid") return "shipped";
  if (order.status === "shipped") return "delivered";
  return order.status;
}

export function cancelOrder(order, now) {
  const expired = now - order.paidAt > CANCELABLE_MS;
  if (expired) {
    throw new Error("支払いから 7 日を過ぎた注文はキャンセルできない");
  }
  return { ...order, status: "cancelled" };
}
