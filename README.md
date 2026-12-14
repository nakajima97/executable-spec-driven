# executable-spec-driven（実行可能仕様駆動開発）

注意：
- v1 → v2への更新中
- 動くのはreleaseにある

## ワークフローの概要
GitHub Issueを起点に、要件定義 → 実装準備 → 実装まで一貫して進める実行可能仕様駆動開発のワークフローです。  
実装前にStorybook / OpenAPI / DBスキーマ / ログ形式などの実行可能な仕様（executable specification）を確定させ、テストコードを仕様書として扱います。
ステップを踏んで進めますがissueがあれば `/dev` skillだけが入り口となります。

## ワークフローの使い方

1. `/create-issue` skillまたは手動でissueを作成
2. 壁打ちをして要件を決める
3. `feature/{issue番号}-` で始まる名前でブランチを作成する（例: `feature/28-add-csv-export`）
4. `/dev {issue番号}` skillで実装を開始する

`/dev {issue番号}` skillは中断が可能で再開するときは `/dev {issue番号}` を実行するだけ。  
`/dev {issue番号}` を実行するとstorybookやOpenAPI仕様書など動作可能なもので仕様を固めていきます。  
仕様を人が確認して承認すれば後は実装を進めていきます。  
承認は、`/dev` が示すコマンドで人が仕様のタグ（`spec/#{issue番号}/{番号}`）を打つことです。Claude はタグを操作できないので、Claude の外のターミナルで実行します。  

## 前提として必要なもの

- Claude Code
- 認証済みの gh CLI（issue へのコメント、PR、自動マージで使う）
- Node.js（gate.mjs と spec-tag.mjs を動かす）
- GitHub のリポジトリ設定で auto-merge を許可しておくこと（自動マージで使う）

## インストール方法

準備中
