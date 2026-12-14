import { test } from "node:test";
import assert from "node:assert/strict";
import { calcShipping } from "./shipping.js";

test("小計が 0 なら送料は 0", () => {
  assert.equal(calcShipping(0), 0);
});

test("小計が 1000 なら送料は 500", () => {
  assert.equal(calcShipping(1000), 500);
});
