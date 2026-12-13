# バックエンドの構成

Hono。モジュールごとに分ける。API 契約は `openapi.yaml` を手で書く（生成しない）。DB は Drizzle。

```
src/backend/
├── openapi.yaml                         # [仕様: API 契約]
├── drizzle/                             # [仕様: DB] migration（drizzle-kit generate の出力）
├── src/
│   ├── db/
│   │   └── schema.ts                    # [仕様: DB] migration の生成元
│   └── modules/
│       └── order/
│           ├── route.ts                 # 実装
│           ├── service.ts               # 実装
│           ├── repository.ts            # 実装
│           └── order.int.test.ts        # [仕様: 受け入れテスト]
└── test/
    └── factories/                       # [仕様: テストデータ] 結合テストのファクトリ
```

- ER 図: `docs/er-diagram.md`（[仕様: DB]）
- オラクル: なし
- migration の生成: `npx drizzle-kit generate`
