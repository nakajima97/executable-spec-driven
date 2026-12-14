# #21 リファクタ: 関数名は動詞で始める
labels: refactor
state: open

## 違反している規約
[docs/coding-standards/naming.md#関数名は動詞で始める](docs/coding-standards/naming.md#関数名は動詞で始める)

## 違反箇所
起票時のコミット時点
- `src/payment/capture.mjs:1-8` 関数名 `capturedPayment` が動詞で始まっていない

## 振る舞いを固定しているテスト
- `src/payment/capture.int.test.mjs`

## 完了条件
- `src/payment/capture.mjs` の関数名が動詞で始まっている
- 結合テストを変えずにゲートに合格する
