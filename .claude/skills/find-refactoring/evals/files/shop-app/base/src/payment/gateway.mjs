export function parsePayment(res) {
  // 規約の例外（naming.md#真偽値の命名）: 決済 API のレスポンスの名前に合わせる
  const captured = res.captured;
  return { id: res.id, captured, amount: res.amount };
}
