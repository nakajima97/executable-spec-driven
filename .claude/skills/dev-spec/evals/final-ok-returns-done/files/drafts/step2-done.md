## [dev] ステップ 2 完了: 仕様の合意

### 合意した振る舞い
- GET /orders の各注文に paymentStatus を返す
  - 支払いが paid の注文は paid
  - 支払いのレコードがない注文と、支払いが pending の注文は unpaid
  - 支払いが failed の注文は failed

### 仕様のファイル
- src/backend/openapi.yaml
- src/frontend/src/features/order/presentational/OrderList/index.tsx
- src/frontend/src/features/order/presentational/OrderList/OrderList.stories.tsx（order/OrderList: MixedPaymentStatus / Empty）

### 確認で決めたこと
- 支払い状況のラベルの位置と色は order/OrderList のとおり
- 支払いのレコードがない注文は、pending と同じく未払いとする
- 未払いのまま 3 日以上たった注文の強調は、今回はやらない

### 仕様にしなかった種類
- DB: 既存の payments テーブルで足りるため
- 複雑なロジック: 支払い状況の対応づけは 3 通りだけで、受け入れテストで足りるため
- テストデータ: 既存のファクトリで足りるため
