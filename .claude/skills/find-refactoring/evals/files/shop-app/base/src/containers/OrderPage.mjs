import { Heading } from "../presentational/Heading.mjs";

export function renderOrderPage(order) {
  const price = `<span class="price">¥${order.amount.toLocaleString("ja-JP")}</span>`;
  return `<main>${Heading(`注文 ${order.id}`)}${price}</main>`;
}
