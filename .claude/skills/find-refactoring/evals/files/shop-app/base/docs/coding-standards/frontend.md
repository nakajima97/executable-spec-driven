# フロントエンド

## 同じ見た目の部品は presentational に共通化する

2 つ以上の container で同じ HTML を組み立てているときは、`src/presentational/` に部品として切り出し、container からはそれを呼ぶ。見た目の変更を 1 か所で済ませるため。
