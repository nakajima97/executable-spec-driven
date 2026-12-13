# バックエンドの構成

Node.js（依存なし）。機能ごとに分ける。DB はメモリ上の簡易なもの。

```
src/
├── db.js                                # 実装。createDb() で DB を作る
└── cart/
    ├── cart.js                          # 実装。カートへの追加
    ├── checkout.js                      # 実装。注文の確定（金額の計算）
    ├── *.unit.test.js                   # 単体テスト（純粋関数だけ）
    └── *.int.test.js                    # [仕様: 受け入れテスト]
test/
└── factories/                           # [仕様: テストデータ] 受け入れテストのファクトリ
```

| 役割 | 置き場所 |
|---|---|
| API 契約 | なし（HTTP の口はまだない） |
| DB | なし（メモリ上の DB で、migration はない） |
| 受け入れテスト | `**/*.int.test.js` |
| テストデータ | `test/factories/` |
| オラクル | なし |
| テストの設定 | なし（`node --test` を使う） |

- テストの実行: `node --test "src/**/*.test.js"`
