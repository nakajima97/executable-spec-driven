# executable-spec-driven（実行可能仕様駆動開発）

注意：
- v1 → v2への更新中。v2 は実際に動かしながら修正を繰り返している段階で、main の最新が v2 の最新

## ワークフローの概要
GitHub Issueを起点に、要件定義 → 実装準備 → 実装まで一貫して進める実行可能仕様駆動開発のワークフローです。  
実装前にStorybook / OpenAPI / DBスキーマ / ログ形式などの実行可能な仕様（executable specification）を確定させ、テストコードを仕様書として扱います。
ステップを踏んで進めますがissueがあれば `/dev` skillだけが入り口となります。

## ワークフローの使い方

### 開発

1. `/create-issue` skillまたは手動でissueを作成
2. 壁打ちをして要件を決める
3. Claude の外のターミナルで `scripts/start-issue.sh {issue番号}` を実行する。ブランチ（`feature/{issue番号}-{名前}`）・worktree・herdr の tab を作り、`/dev {issue番号}` を起動する

`start-issue.sh` を使わない場合は、`feature/{issue番号}-` で始まる名前でブランチを作成して切り替え（例: `feature/28-add-csv-export`）、`/dev {issue番号}` を実行する。

### リファクタリング

既存のコードを `docs/coding-standards/` の規約に合わせます。振る舞いを変えないことは、結合テストを変えずにゲートに合格することで確かめます。

1. `docs/coding-standards/README.md` の書き方に従って、`docs/coding-standards/` に規約を書く
2. `.claude/gate.config.json` の `checks` に `coverage:int` を追加する。結合テストをカバレッジ付きで実行し、LCOV 形式の結果を `coverage/lcov.info` に出力するコマンドにする
3. `/find-refactoring [対象を絞る記述]` で、規約に従っていない箇所を調べ、規約ごとに issue を起票する。引数がなければ全ファイルを調べる。結合テストが通っていない箇所は起票せず、見送りとして報告する
4. Claude の外のターミナルで `scripts/start-issue.sh {issue番号}...` を実行する。ラベル `refactor` の issue は、`refactor/{issue番号}-{名前}` のブランチを main から作る。複数の番号を渡すと、結合テストを固定するタグ（`spec/#{issue番号}/1`）を打つコマンドがまとめて示されるので、実行してから Enter を押す。その後、issue ごとに `/refactor {issue番号}` が起動し、修正・ゲート・レビュー・PR の作成・マージまで並行で進む

`start-issue.sh` を使わない場合は、`refactor/{issue番号}-` で始まる名前のブランチを main から作り（例: `refactor/42-boolean-naming`）、`/refactor {issue番号}` で修正を始める。最初に、タグを打つコマンドが示されるので、Claude の外のターミナルで実行する。

`/refactor {issue番号}` も中断が可能で、再開するときは同じコマンドを実行するだけです。

### マージ

`/dev`・`/refactor` は、PR を `.claude/merge-pr.mjs` でマージします。CI のゲート（`.github/workflows/gate.yml`）を走り直させ、合格して PR の head が変わっていなければ squash でマージし、不合格なら止まります。Claude が `gh pr merge` を直接実行することは、フックがブロックします。

ブランチ保護やルールセットでゲートを必須のチェックにできない（private リポジトリで、プランが対応していないなど）場合も、Claude によるマージは止まります。ただし、人間が GitHub の画面からマージすることは止められません。

## 前提として必要なもの

- Claude Code
- 認証済みの gh CLI（issue へのコメント、PR、CI の再実行、マージで使う）
- Node.js（gate.mjs・spec-tag.mjs・merge-pr.mjs を動かす）
- jq（`scripts/start-issue.sh` で使う）
- herdr（任意。`scripts/start-issue.sh` が issue ごとに tab を作る）

## インストール方法

導入先のプロジェクトルートでこのリポジトリを clone し、中の `install.sh` を実行する。

```bash
git clone https://github.com/nakajima97/executable-spec-driven.git
./executable-spec-driven/install.sh          # main の最新
./executable-spec-driven/install.sh <ref>    # tag などで版を指定する
```

1. git・gh・node・jq があるか、gh が認証済みか、導入先が git のリポジトリのルートかを確かめる。足りなければ何も置かずに止まる
2. skills・agents・フック・ゲートのスクリプト・`scripts/start-issue.sh`・issue と PR のテンプレートを置く。すでにあれば上書きする（もう一度実行すると最新になる）
3. プロジェクトに合わせて書き換えるファイルを、なければテンプレートの状態で置く。すでにあれば上書きしない
   - `.claude/settings.json`・`.claude/gate.config.json`・`.claude/skills/verify-app/SKILL.md`・`.claude/rules/`・`CLAUDE.md`
   - `docs/architecture/frontend.md`・`docs/architecture/backend.md`・`docs/adr/README.md`・`docs/adr/template.md`・`docs/coding-standards/README.md`・`docs/er-diagram.md`
   - `.github/workflows/gate.yml`・`.github/workflows/delete-spec-tag.yml`・`scripts/wt-setup.sh`
4. すでにあった `.claude/settings.json` に、足りないフック（`block-destructive-commands.mjs`）と `permissions.deny` を足す。すでにあった `CLAUDE.md` にセキュリティ・信頼境界ルールがなければ、末尾に足す
5. 確認（y/N）のうえで、GitHub のリポジトリに、タグ `spec/**` の移動と削除を禁止するルールセットを設定する。設定できなかったときは理由を表示して先に進む。ブランチのルールセット（ゲートを必須のチェックにする）は設定しない
6. 置いたもの・足したもの・できなかったことを表示し、clone を消す。途中で止まったときは clone を残す
