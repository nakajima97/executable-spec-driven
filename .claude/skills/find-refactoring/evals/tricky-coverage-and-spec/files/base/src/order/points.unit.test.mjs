import { strict as assert } from "node:assert";
import { test } from "node:test";
import { calcPoints } from "./points.mjs";

test("ゴールド会員は 5%、それ以外は 1% のポイントを付ける", () => {
  assert.equal(calcPoints(1000, { rank: "gold" }), 50);
  assert.equal(calcPoints(1000, { rank: "silver" }), 10);
});
