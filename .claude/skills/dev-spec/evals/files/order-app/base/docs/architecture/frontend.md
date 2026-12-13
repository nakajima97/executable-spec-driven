# フロントエンドの構成

React（TanStack Router）。presentational と container をディレクトリで分ける。

```
src/frontend/src/
├── routes/                              # TanStack Router のルートファイル（実装）
│   ├── _authenticated/
│   │   └── orders.tsx                   # 注文一覧のルート
│   └── -Orders.int.test.tsx             # [仕様: 受け入れテスト] ルートの結合テスト
├── components/
│   ├── shadcn/ui/                       # [仕様: 画面] shadcn/ui の基本コンポーネント
│   └── presentational/                  # [仕様: 画面] 共有の presentational
├── features/
│   └── order/
│       ├── presentational/              # [仕様: 画面] props を受け取って描画するだけ
│       │   └── OrderList/
│       │       ├── index.tsx
│       │       └── OrderList.stories.tsx
│       ├── containers/                  # 実装。データを取得して presentational に渡す
│       │   └── OrderListContainer/
│       │       └── index.tsx
│       ├── requests/                    # 実装。Hono RPC クライアントでの API 通信
│       └── types/                       # 実装
├── styles/                              # [仕様: 画面] グローバル CSS
└── test/
    └── handlers/                        # [仕様: テストデータ] 結合テストの API のモック
```

- 受け入れテスト: `*.int.test.tsx`
- 単体テスト: `*.unit.test.ts`（純粋関数だけ）
- API のモック: `src/frontend/src/test/handlers/`
