export function capturedPayment(res, ledger) {
  // 規約の例外（naming.md#真偽値の命名）: 決済 API のレスポンスの名前に合わせる
  const captured = res.captured;
  if (captured) {
    ledger.push({ type: "capture", id: res.id, amount: res.amount });
  }
  return { id: res.id, captured };
}
