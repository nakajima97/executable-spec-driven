const FREE_SHIPPING_THRESHOLD = 5000;
const SHIPPING_FEE = 500;

export function calcShipping(subtotal) {
  if (subtotal === 0) return 0;
  return subtotal > FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_FEE;
}
