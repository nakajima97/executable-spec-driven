import { calcShipping } from "./shipping.js";

export function checkout(db, userId) {
  let subtotal = 0;
  for (const item of db.cartItems) {
    if (item.userId !== userId) continue;
    subtotal += db.products.get(item.productId).price * item.quantity;
  }
  const shipping = calcShipping(subtotal);
  return { subtotal, shipping, total: subtotal + shipping };
}
