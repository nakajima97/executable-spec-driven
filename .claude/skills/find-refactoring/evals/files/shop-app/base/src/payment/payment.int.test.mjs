import { strict as assert } from "node:assert";
import { test } from "node:test";
import { parsePayment } from "./gateway.mjs";
import { refundPayment } from "./refund.mjs";

test("決済 API のレスポンスを決済にする", () => {
  assert.deepEqual(parsePayment({ id: "p1", captured: true, amount: 1000, raw: "x" }), { id: "p1", captured: true, amount: 1000 });
});

test("確定した決済は返金し、台帳に記録する", () => {
  const ledger = [];
  assert.equal(refundPayment({ id: "p1", captured: true, amount: 1000 }, ledger), true);
  assert.deepEqual(ledger, [{ type: "refund", id: "p1", amount: 1000 }]);
});

test("確定していない決済は返金しない", () => {
  const ledger = [];
  assert.equal(refundPayment({ id: "p2", captured: false, amount: 1000 }, ledger), false);
  assert.deepEqual(ledger, []);
});
