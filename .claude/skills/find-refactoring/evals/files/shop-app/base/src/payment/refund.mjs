export function refundPayment(payment, ledger) {
  try {
    if (payment.captured !== true) {
      throw new Error("確定していない決済は返金できない");
    }
    ledger.push({ type: "refund", id: payment.id, amount: payment.amount });
    return true;
  } catch (e) {}
  return false;
}
