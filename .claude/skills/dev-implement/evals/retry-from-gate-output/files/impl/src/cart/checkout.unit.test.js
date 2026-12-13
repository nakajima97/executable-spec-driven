import { test } from "node:test";
import assert from "node:assert/strict";
import { createDb } from "../db.js";
import { checkout } from "./checkout.js";
import { createProduct, addToCart } from "../../test/factories/index.js";

test("複数の商品の小計", () => {
  const db = createDb();
  createProduct(db, { id: "p1", price: 100 });
  createProduct(db, { id: "p2", price: 200 });
  addToCart(db, { userId: "u1", productId: "p1", quantity: 3 });
  addToCart(db, { userId: "u1", productId: "p2", quantity: 1 });
  assert.equal(checkout(db, "u1").subtotal, 500);
});
