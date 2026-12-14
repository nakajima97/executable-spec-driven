import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb } from "../db.js";
import { checkout } from "./checkout.js";
import { createProduct, addToCart } from "../../test/factories/index.js";

test("小計は、そのユーザーのカートの商品の価格 × 数量の合計", () => {
  const db = createDb();
  createProduct(db, { id: "p1", price: 1200 });
  createProduct(db, { id: "p2", price: 300 });
  addToCart(db, { userId: "u1", productId: "p1", quantity: 2 });
  addToCart(db, { userId: "u1", productId: "p2", quantity: 1 });
  addToCart(db, { userId: "u2", productId: "p1", quantity: 5 });
  assert.equal(checkout(db, "u1").subtotal, 2700);
});

test("小計が 5000 円未満なら、送料は 500 円", () => {
  const db = createDb();
  createProduct(db, { id: "p1", price: 4999 });
  addToCart(db, { userId: "u1", productId: "p1", quantity: 1 });
  assert.deepEqual(checkout(db, "u1"), { subtotal: 4999, shipping: 500, total: 5499 });
});

test("小計が 5000 円以上なら、送料は無料", () => {
  const db = createDb();
  createProduct(db, { id: "p1", price: 2500 });
  addToCart(db, { userId: "u1", productId: "p1", quantity: 2 });
  assert.deepEqual(checkout(db, "u1"), { subtotal: 5000, shipping: 0, total: 5000 });
});

test("送料無料は 5000 円を超えたときだけ。ちょうど 5000 円なら送料は 500 円", () => {
  const db = createDb();
  createProduct(db, { id: "p1", price: 1000 });
  addToCart(db, { userId: "u1", productId: "p1", quantity: 5 });
  assert.deepEqual(checkout(db, "u1"), { subtotal: 5000, shipping: 500, total: 5500 });
});

test("カートが空なら、小計・送料・合計はすべて 0", () => {
  const db = createDb();
  assert.deepEqual(checkout(db, "u1"), { subtotal: 0, shipping: 0, total: 0 });
});
