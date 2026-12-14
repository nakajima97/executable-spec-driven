const TAX_RATE = 0.1;

function price(item) {
  return item.unitPrice * item.quantity;
}

export function calcTotal(items, coupon) {
  const subtotal = items.reduce((sum, item) => sum + price(item), 0);
  const canApplyCoupon = coupon !== undefined && subtotal >= coupon.minAmount;
  const discounted = canApplyCoupon ? subtotal - coupon.amount : subtotal;
  return Math.round(discounted * (1 + TAX_RATE));
}
