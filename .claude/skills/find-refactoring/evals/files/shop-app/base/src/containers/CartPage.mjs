import { Heading } from "../presentational/Heading.mjs";

export function renderCartPage(cart) {
  const price = `<span class="price">¥${cart.amount.toLocaleString("ja-JP")}</span>`;
  return `<main>${Heading("カート")}${price}</main>`;
}
