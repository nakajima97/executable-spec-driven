export function createProduct(db, { id, price }) {
  db.products.set(id, { id, price });
}

export function addToCart(db, { userId, productId, quantity }) {
  db.cartItems.push({ userId, productId, quantity });
}
