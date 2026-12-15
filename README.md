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

## リファクタリングの使い方

既存のコードを `docs/coding-standards/` の規約に合わせます。振る舞いを変えないことは、結合テストを変えずにゲートに合格することで確かめます。

1. `docs/templates/coding-standards/README.md` を参考に、`docs/coding-standards/` に規約を書く
2. `.claude/gate.config.json` の `checks` に `coverage:int` を追加する。結合テストをカバレッジ付きで実行し、LCOV 形式の結果を `coverage/lcov.info` に出力するコマンドにする
3. `/find-refactoring [対象を絞る記述]` で、規約に従っていない箇所を調べ、規約ごとに issue を起票する。引数がなければ全ファイルを調べる。結合テストが通っていない箇所は起票せず、見送りとして報告する
4. `refactor/{issue番号}-` で始まる名前のブランチを main から作る（例: `refactor/42-boolean-naming`）
5. `/refactor {issue番号}` で修正を始める。最初に、結合テストを固定するタグ（`spec/#{issue番号}/1`）を打つコマンドが示されるので、Claude の外のターミナルで実行する。その後は修正・ゲート・レビュー・PR の作成・自動マージの予約まで進む

`/refactor {issue番号}` も中断が可能で、再開するときは同じコマンドを実行するだけです。

## 前提として必要なもの

- Claude Code
- 認証済みの gh CLI（issue へのコメント、PR、自動マージで使う）
- Node.js（gate.mjs と spec-tag.mjs を動かす）
- GitHub のリポジトリ設定で auto-merge を許可しておくこと（自動マージで使う）

## CI の設定

`docs/templates/workflows/` のテンプレートを `.github/workflows/` に写して使います。

| テンプレート | 役割 |
|---|---|
| `gate.yml` | PR を、仕様のタグの版のゲートで判定する。`feature/{issue番号}-`・`refactor/{issue番号}-` 以外のブランチは対象外として合格にする |
| `delete-spec-tag.yml` | PR がマージされたら、その issue の仕様のタグを消す |

1. `gate.yml` の「依存を入れる」の前後に、`.claude/gate.config.json` の `checks` のコマンドを動かすための準備（ブラウザ・DB など）を足す
2. ブランチ保護（またはルールセット）で、main への PR にジョブ「ゲート」の合格を必須にする。自動マージは、このチェックの合格を待ってマージする
3. タグ `spec/**` をルールセットで保護し、移動と削除を禁止する。例外（bypass）には GitHub Actions だけを入れる（`delete-spec-tag.yml` が消すため）
4. `.claude/settings.json` の `permissions.deny` に `Edit(.github/workflows/**)` を入れ、Claude にワークフローを書き換えさせない

## インストール方法

準備中
