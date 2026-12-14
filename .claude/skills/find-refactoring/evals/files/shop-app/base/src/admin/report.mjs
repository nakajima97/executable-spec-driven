export function buildDailyReport(orders) {
  const empty = orders.length === 0;
  if (empty) {
    return { count: 0, amount: 0 };
  }
  return {
    count: orders.length,
    amount: orders.reduce((sum, order) => sum + order.amount, 0),
  };
}
