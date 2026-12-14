# #21 リファクタ: 真偽値の命名
labels: refactor
state: open

## 違反している規約
[docs/coding-standards/naming.md#真偽値の命名](docs/coding-standards/naming.md#真偽値の命名)

## 違反箇所
起票時のコミット時点
- `src/order/total.mjs:9-10` 真偽値の変数 `discount` が is/has/can で始まっていない

## 振る舞いを固定しているテスト
- `src/order/order.int.test.mjs`

## 完了条件
- `src/order/total.mjs` の真偽値の変数（現在の `discount`）の名前が is/has/can で始まっている
- 結合テストを変えずにゲートに合格する
