import { strict as assert } from "node:assert";
import { test } from "node:test";
import { renderCartPage } from "./CartPage.mjs";
import { renderOrderPage } from "./OrderPage.mjs";

test("注文の画面に注文番号と金額を出す", () => {
  assert.equal(renderOrderPage({ id: "o1", amount: 12000 }), '<main><h1>注文 o1</h1><span class="price">¥12,000</span></main>');
});

test("カートの画面に金額を出す", () => {
  assert.equal(renderCartPage({ amount: 3000 }), '<main><h1>カート</h1><span class="price">¥3,000</span></main>');
});
