import { strict as assert } from "node:assert";
import { test } from "node:test";
import { capturedPayment } from "./capture.mjs";

test("確定した決済を台帳に記録する", () => {
  const ledger = [];
  assert.deepEqual(capturedPayment({ id: "p1", captured: true, amount: 500 }, ledger), { id: "p1", captured: true });
  assert.deepEqual(ledger, [{ type: "capture", id: "p1", amount: 500 }]);
});

test("確定していない決済は台帳に記録しない", () => {
  const ledger = [];
  assert.deepEqual(capturedPayment({ id: "p2", captured: false, amount: 500 }, ledger), { id: "p2", captured: false });
  assert.deepEqual(ledger, []);
});
