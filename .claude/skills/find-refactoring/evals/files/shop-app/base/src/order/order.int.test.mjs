import { strict as assert } from "node:assert";
import { test } from "node:test";
import { getNextStatus } from "./status.mjs";
import { calcTotal } from "./total.mjs";

const items = [
  { unitPrice: 1000, quantity: 2 },
  { unitPrice: 500, quantity: 1 },
];

test("クーポンの条件を満たせば値引きしてから税を足す", () => {
  assert.equal(calcTotal(items, { minAmount: 2000, amount: 300 }), 2420);
});

test("クーポンの条件を満たさなければ値引きしない", () => {
  assert.equal(calcTotal(items, { minAmount: 5000, amount: 300 }), 2750);
});

test("クーポンがなければ値引きしない", () => {
  assert.equal(calcTotal(items), 2750);
});

test("支払い済みの注文は発送済みに進む", () => {
  const paid = { status: "paid" };
  assert.equal(getNextStatus(paid), "shipped");
  assert.equal(getNextStatus({ status: "shipped" }), "delivered");
  assert.equal(getNextStatus({ status: "cancelled" }), "cancelled");
});
