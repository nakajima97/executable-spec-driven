export function addItem(db, userId, productId, quantity) {
  if (!db.products.has(productId)) throw new Error(`商品 ${productId} がない`);
  if (!Number.isInteger(quantity) || quantity <= 0) throw new Error("数量は 1 以上の整数にする");
  db.cartItems.push({ userId, productId, quantity });
}
