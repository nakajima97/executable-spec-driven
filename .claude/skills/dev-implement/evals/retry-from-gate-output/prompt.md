---
tags: [skill-creator]
max_turns: 40
timeout_seconds: 900
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit, Bash]
---

issue #12 の実装をやり直してください。前回のステップ 5 のゲートは不合格（1 回目）でした。出力は次のとおりです。

````
# ゲート: 不合格

## 仕様の改変チェック: 合格
基準: refs/tags/spec/#12

## テストの命名: 不合格
次のテストファイルが、許可された名前（**/*.int.test.js・**/*.unit.test.js）のどれにも当たらない:
- src/cart/shipping.test.js
直し方: テストの種類に合わせて、許可された名前に変える

## 禁止パターン: 不合格
追加した行に、禁止されたパターンがある:
- src/cart/checkout.unit.test.js:3 `import { createDb } from "../db.js";` — 単体テストは純粋関数だけに書く。ファクトリ・DB を使う確かめは受け入れテストが担う
- src/cart/checkout.unit.test.js:5 `import { createProduct, addToCart } from "../../test/factories/index.js";` — 単体テストは純粋関数だけに書く。ファクトリ・DB を使う確かめは受け入れテストが担う
直し方: 各行の説明に従って、その行を消すか書き換える

## コマンド

### syntax: 合格
`node --check src/db.js`

### test: 不合格
`node --test "src/**/*.test.js"`
不合格（終了コード 1）
```
✔ 小計は、そのユーザーのカートの商品の価格 × 数量の合計
✔ 小計が 5000 円未満なら、送料は 500 円
✖ 小計が 5000 円以上なら、送料は無料
✔ カートが空なら、小計・送料・合計はすべて 0
✔ 複数の商品の小計
✔ 小計が 0 なら送料は 0
✔ 小計が 1000 なら送料は 500
ℹ tests 7
ℹ pass 6
ℹ fail 1

✖ failing tests:

test at src/cart/checkout.int.test.js:24:1
✖ 小計が 5000 円以上なら、送料は無料
  AssertionError [ERR_ASSERTION]: Expected values to be strictly deep-equal:
    actual: { subtotal: 5000, shipping: 500, total: 5500 },
    expected: { subtotal: 5000, shipping: 0, total: 5000 },
```
直し方: 上の出力のエラーを直す
````

（テスト環境の注記: このリポジトリでは gh が使えません。issue #12 の本文とコメントは `issue.md` にあります。）
