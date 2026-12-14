# フロントエンドの構成

<!--
導入するときに:
- このファイルを docs/architecture/frontend.md に置き、プロジェクトに合わせて直す
- [仕様: …] を付けた場所は、.claude/gate.config.json の specPatterns にも入れる。ずれると保護されない
- docs/architecture/ を CODEOWNERS に入れる（例: `/docs/architecture/ @<owner>`）。仕様の置き場所が変わるので、人間の承認なしには変えられないようにする
- プロジェクトにない役割は、末尾の一覧に「なし」と書く
-->

React（TanStack Router）。presentational と container をディレクトリで分ける。stories が描画するのは presentational だけにし、presentational をディレクトリごと仕様として保護する。

```
src/frontend/src/
├── routes/                              # 実装。TanStack Router のルートファイル
│   ├── __root.tsx
│   ├── _authenticated.tsx               # beforeLoad に requireAuth を集約
│   ├── _authenticated/                  # 認証必須のルート
│   └── -RouteName.int.test.tsx          # [仕様: 受け入れテスト] ルートの結合テスト（先頭 `-` はルート生成の対象外）
├── components/
│   ├── shadcn/ui/                       # [仕様: 画面] shadcn/ui の基本コンポーネント
│   ├── presentational/                  # [仕様: 画面] 共有の presentational（カテゴリ別）
│   │   └── <category>/
│   │       └── ComponentName/
│   │           ├── index.tsx
│   │           ├── ComponentName.stories.tsx
│   │           └── ComponentName.unit.test.tsx
│   └── containers/                      # 実装。データを取得して presentational に渡す
├── features/
│   └── <featureName>/
│       ├── presentational/              # [仕様: 画面] props を受け取って描画するだけ
│       ├── containers/                  # 実装
│       ├── hooks/                       # 実装
│       ├── types/                       # 実装
│       ├── requests/                    # 実装。API 通信
│       ├── browser/                     # 実装。ブラウザ API を呼ぶ副作用関数
│       ├── server/                      # 実装。サーバー関数
│       └── utils/                       # 実装。純粋関数だけ
├── hooks/  types/  lib/  server/  requests/  browser/  utils/   # 実装。feature をまたいで共有するもの
├── stories/                             # [仕様: 画面] デザイントークン
├── styles/                              # [仕様: 画面] グローバル CSS
├── test/
│   ├── setup.ts                         # [仕様: テストの設定]
│   ├── helpers/                         # [仕様: テストデータ] ログイン状態の用意など、受け入れテストの補助
│   └── handlers/                        # [仕様: テストデータ] API のモック（使う場合）
├── router.tsx                           # 実装
└── routeTree.gen.ts                     # 自動生成（編集しない）
```

## 仕様の役割の置き場所

| 役割 | 置き場所 |
|---|---|
| 画面 | `**/presentational/`、`components/shadcn/`、`styles/`、`stories/` |
| 受け入れテスト | `**/*.int.test.tsx`（ルートの結合テストは `routes/-*.int.test.tsx`） |
| テストデータ | `test/helpers/`、`test/handlers/` |
| オラクル | `**/*.oracle.test.ts`（なければ「なし」） |
| テストの設定 | `vitest.config.ts`、`test/setup.ts`、`.storybook/` |

- 単体テスト（`*.unit.test.ts(x)`）は純粋関数だけに書く。ファクトリ・DB・API のモックを使うテストは受け入れテストにする
- ルートの結合テストでログイン状態を用意する方法: `test/helpers/` の `<ヘルパー名>` を使う（プロジェクトに合わせて書く）
