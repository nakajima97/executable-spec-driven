# executable-spec-driven（実行可能仕様駆動開発）

注意：
- v1 → v2への更新中。v2 は実際に動かしながら修正を繰り返している段階で、main の最新が v2 の最新

## ワークフローの概要
GitHub Issueを起点に、要件定義 → 実装準備 → 実装まで一貫して進める実行可能仕様駆動開発のワークフローです。  
実装前にStorybook / OpenAPI / DBスキーマ / ログ形式などの実行可能な仕様（executable specification）を確定させ、テストコードを仕様書として扱います。
ステップを踏んで進めますがissueがあれば `/dev` skillだけが入り口となります。

## ワークフローの使い方

1. `/create-issue` skillまたは手動でissueを作成
2. 壁打ちをして要件を決める
3. Claude の外のターミナルで `scripts/start-issue.sh {issue番号}` を実行する。ブランチ（`feature/{issue番号}-{名前}`）・worktree・herdr の tab を作り、`/dev {issue番号}` を起動する

`start-issue.sh` を使わない場合は、`feature/{issue番号}-` で始まる名前でブランチを作成して切り替え（例: `feature/28-add-csv-export`）、`/dev {issue番号}` を実行する。

### `scripts/start-issue.sh`

- ブランチ名は、issue のタイトルと本文から `claude -p` で英語のケバブケースの案を作り、Enter で確定する（その場で書き換えてもよい）
- `feature/{issue番号}-`（リファクタなら `refactor/{issue番号}-`）のブランチや worktree がすでにあれば、作り直さずに使う。中断した `/dev` の再開にも使える
- worktree は `../{リポジトリ名}-wt/issue-{issue番号}` に作る。作ったときに `scripts/wt-setup.sh` があれば `scripts/wt-setup.sh {issue番号} {worktreeのパス}` を実行する。依存のインストールやポート・DB を worktree ごとに分ける処理は、`docs/templates/wt-setup.sh` を参考に導入先で書く
- herdr の中で実行すると、issue ごとに tab を作って起動する。herdr の外なら、起動するコマンドを表示する
- issue 番号を複数渡すと、並行で進める（例: `scripts/start-issue.sh 41 42 43`）

`/dev {issue番号}` skillは中断が可能で再開するときは `/dev {issue番号}` を実行するだけ。  
`/dev {issue番号}` を実行するとstorybookやOpenAPI仕様書など動作可能なもので仕様を固めていきます。  
仕様を人が確認して承認すれば後は実装を進めていきます。  
承認は、`/dev` が示すコマンドで人が仕様のタグ（`spec/#{issue番号}/{番号}`）を打つことです。Claude はタグを操作できないので、Claude の外のターミナルで実行します。  

## リファクタリングの使い方

既存のコードを `docs/coding-standards/` の規約に合わせます。振る舞いを変えないことは、結合テストを変えずにゲートに合格することで確かめます。

1. `docs/templates/coding-standards/README.md` を参考に、`docs/coding-standards/` に規約を書く
2. `.claude/gate.config.json` の `checks` に `coverage:int` を追加する。結合テストをカバレッジ付きで実行し、LCOV 形式の結果を `coverage/lcov.info` に出力するコマンドにする
3. `/find-refactoring [対象を絞る記述]` で、規約に従っていない箇所を調べ、規約ごとに issue を起票する。引数がなければ全ファイルを調べる。結合テストが通っていない箇所は起票せず、見送りとして報告する
4. Claude の外のターミナルで `scripts/start-issue.sh {issue番号}...` を実行する。ラベル `refactor` の issue は、`refactor/{issue番号}-{名前}` のブランチを main から作る。複数の番号を渡すと、結合テストを固定するタグ（`spec/#{issue番号}/1`）を打つコマンドがまとめて示されるので、実行してから Enter を押す。その後、issue ごとに `/refactor {issue番号}` が起動し、修正・ゲート・レビュー・PR の作成・自動マージの予約まで並行で進む

`start-issue.sh` を使わない場合は、`refactor/{issue番号}-` で始まる名前のブランチを main から作り（例: `refactor/42-boolean-naming`）、`/refactor {issue番号}` で修正を始める。最初に、タグを打つコマンドが示されるので、Claude の外のターミナルで実行する。

`/refactor {issue番号}` も中断が可能で、再開するときは同じコマンドを実行するだけです。

## 前提として必要なもの

- Claude Code
- 認証済みの gh CLI（issue へのコメント、PR、自動マージで使う）
- Node.js（gate.mjs と spec-tag.mjs を動かす）
- jq（`scripts/start-issue.sh`・`scripts/doctor.sh` で使う）
- herdr（任意。`scripts/start-issue.sh` が issue ごとに tab を作る）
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

導入先のプロジェクトルートでこのリポジトリを clone し、中の `install.sh` を実行する。

```bash
git clone https://github.com/nakajima97/executable-spec-driven.git
./executable-spec-driven/install.sh          # main の最新
./executable-spec-driven/install.sh <ref>    # tag などで版を指定する
```

- skills・agents・フック・ゲートのスクリプト・`scripts/start-issue.sh`・`scripts/doctor.sh`・issue と PR のテンプレート・`docs/templates/` を置く。すでにあれば上書きする（もう一度実行すると最新になる）
- `.claude/settings.json`・`.claude/rules/`・`CLAUDE.md` は、なければ置き、あれば上書きしない
- 最後に `scripts/doctor.sh` で足りないものを一覧にし、clone を消す。失敗したときは clone を残す

`scripts/doctor.sh` は、導入した後も何度でも実行できる。ローカルのツール、`docs/templates/` から作るファイル、`.claude/settings.json` に要る項目、GitHub の設定（auto-merge の許可・`spec/**` タグのルールセット・ゲートの必須チェック）を確かめ、足りないものを一覧にする。
