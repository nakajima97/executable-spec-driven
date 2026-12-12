---
name: dev-auto-launch
description: >
  issue 番号を受け取り、/dev-auto を回す前の定型作業（ブランチ名の決定 → worktree 作成 → claude 起動 →
  /dev-auto の投入 → コメント投稿許可への「はい」）を Herdr の別タブでまとめて行う。
  「/dev-auto-launch <issue番号>」で呼び出す。issue番号は必須引数。ローカルの Herdr 内で実行する前提。
  以下の場面でこのskillを使う:
  - 「/dev-auto-launch <番号>」と呼び出されたとき
  - 「issue #NN の dev-auto を別タブで立ち上げて」「dev-auto の準備をまとめてやって」と言われたとき
---

## 概要

`/dev-auto` を始めるまでの定型作業を、Herdr の新しいタブの中で順に実行する。

1. ブランチ名を決める（命名ルールは create-branch skill と同じ）
2. 新しいタブで `scripts/wt-new.sh` を実行して worktree を作る（ブランチの作成と issue への紐付けはスクリプトの中で `gh issue develop` が行う）
3. 同じタブの worktree で claude を起動し、`/dev-auto <番号>` を送る
4. Step 0 のコメント投稿許可の質問に「はい」と答える

この skill を実行するセッションは起動役に徹し、`/dev-auto` の仕様合意など以降のやり取りは人間がそのタブで行う。

worktree スクリプト（`scripts/wt-new.sh` / `scripts/wt-rm.sh`）に求める振る舞いと、`<worktree ベース名>`・`<worktree パス>` の表記は、
`.claude/skills/auto-loop/SKILL.md` の「worktree スクリプトの前提」が正である。

## 引数

- `<issue番号>`（必須）: 未指定なら「issue番号を指定してください。例: /dev-auto-launch 42」と伝えて終了する

## herdr の扱い

- herdr は単独のコマンドとして実行し、`;` `&&` `||` `|` `$(...)`・バッククォート・リダイレクトで他のコマンドとつながない（つなぐと
  `sandbox.excludedCommands` の除外が効かず PermissionDenied になる。除外はトップレベルのコマンドにしか効かない）
- herdr の引数（引用符の内側）にも `$(...)` やバッククォートを書かない
- pane・tab の ID は herdr の JSON 応答から読み取る。推測しない
- 構文はインストール済みバイナリが正。迷ったら `herdr tab` / `herdr pane` / `herdr wait` などグループ名だけを実行してヘルプを見る
  （引数なしの `herdr` は TUI が起動するため実行しない）。制御系コマンドは JSON を返すが、`pane read` はプレーンテキストを返す
- `herdr wait agent-status` は単一のステータスしか待てない。claude はターン終了後に `idle` ではなく `done` になることがあり、
  `blocked`（対話ダイアログ等）にもなりうるため、`idle` 待ちがタイムアウトしたら `herdr pane get <pane-id>` で現在の状態を確かめて分岐する

## 手順

### 1. 前提の確認

次をそれぞれ別の Bash 呼び出しで実行する。

1. `test "${HERDR_ENV:-}" = 1` が失敗したら「Herdr の外では実行できません。Herdr 内の pane で claude を起動して再実行してください」と伝えて終了する
2. `herdr pane current --current` が JSON を返さなければ、もう一度単独で実行する。それでも失敗したら、`sandbox.excludedCommands` に
   `herdr:*` が入っているかの確認が必要と伝えて終了する（設定変更は人間が行う。自分で settings を書き換えない）
3. `scripts/wt-new.sh` が存在しなければ、`docs/examples/README.md` のパターンに従ってプロジェクト用に用意するよう伝えて終了する
4. `git rev-parse --show-toplevel` でプロジェクトルートを取得する。以降の herdr コマンドには、得たパスを文字列のまま書く

### 2. ブランチ名の決定

`.claude/skills/create-branch/SKILL.md` を Read し、issue の存在と状態の確認・既存のリンクブランチの確認・ブランチ名の推論だけを行う。
`gh issue develop` でのブランチ作成は行わない（ブランチの作成は手順5 の `wt-new.sh` が行うため）。

- issue が存在しない・open でない場合は、create-branch の手順どおり何もせずに終了する
- 既にリンクブランチがある場合は、確認せずにそのブランチ名を使う（`wt-new.sh` は既存のブランチをそのまま使う）

### 3. worktree の有無の確認

```
git worktree list --porcelain | grep -E '^worktree .*/<worktree ベース名>/issue-<番号>$'
```

パスの末尾まで照合するのは、`issue-80` が `issue-801` に誤マッチしないようにするため。

- 出力があれば worktree は作成済みなので、手順5 で `wt-new.sh` を飛ばす
- 出力がなく、`.worktree-registry` に `<番号> ` で始まる行がある場合は、`wt-new.sh` が失敗するため、`scripts/wt-rm.sh` での後片付けが
  必要と伝えて終了する

### 4. タブの作成

```
herdr tab create --no-focus --label "dev-<番号>" --cwd <プロジェクトルート>
```

応答から tab_id と初期 pane の pane_id を読み取る。pane_id が応答に無ければ `herdr pane list` で、その tab_id に属する pane を特定する。
続いて `herdr pane rename <pane-id> "dev-<番号>"` で名前を付ける。

### 5. worktree の作成

手順3 で作成済みと判定した場合は飛ばす。

```
herdr pane run <pane-id> 'bash -c "scripts/wt-new.sh <番号> <ブランチ名>"'
herdr wait output <pane-id> --match "Worktree created successfully|Error:" --regex --timeout 900000
```

- `Worktree created successfully` が出たら、手順3 のコマンドで worktree の実在を確認して次へ進む
- `Error:` が出た・タイムアウトした場合は `herdr pane read <pane-id> --source recent-unwrapped --lines 80` で原因を読み、ユーザーに伝えて
  終了する（タブは原因の確認用に残す）

### 6. claude の起動

```
herdr pane run <pane-id> "cd <worktree パス> && claude"
herdr wait agent-status <pane-id> --status idle --timeout 60000
```

wait が `agent_not_found` で失敗した場合は、起動直後で agent がまだ検出されていないだけのことがあるため、同じ wait をもう一度実行する。
タイムアウトした場合は `herdr pane get <pane-id>` で状態を確かめ、`done` なら起動済みとして次へ進む。

### 7. /dev-auto の投入

```
herdr pane run <pane-id> "/dev-auto <番号> 補足: Step 0 のコメント投稿許可の確認は、AskUserQuestion などの対話ダイアログを使わず通常のテキストで行ってください（起動役が pane 経由のテキストで答えるため）"
herdr wait agent-status <pane-id> --status working --timeout 60000
herdr wait agent-status <pane-id> --status idle --timeout 300000
herdr pane read <pane-id> --source recent-unwrapped --lines 60
```

`idle` 待ちがタイムアウトしたら `herdr pane get <pane-id>` で状態を確かめる（`working` なら同じ wait をもう一度行い、`done` なら `pane read` へ、
`blocked` なら下の「`blocked`」の分岐へ）。読んだ出力で分岐する。

- **コメント投稿許可の質問**（「issue へのコメント投稿を許可して進めてよいですか？」）→ `herdr pane get <pane-id>` で `working` でないことを
  確かめてから `herdr pane run <pane-id> "はい"` を送り、`herdr wait agent-status <pane-id> --status working --timeout 60000` で作業の再開を
  確かめて手順8へ
- **それ以外の質問・確認**（ブランチと issue の不一致・未コミット差分の確認など）→ 答えずに、質問の内容をユーザーに伝えて手順8へ
  （判断は人間がタブで行う）
- **`blocked`・エラー・タイムアウト** → `herdr pane read <pane-id> --source visible --lines 60` で状況を読み、ユーザーに伝えて手順8へ
  （ダイアログには応答しない）

### 8. 結果の報告

次をユーザーに伝えて終了する。タブは閉じない。

```
issue #<番号> の /dev-auto を Herdr のタブ「dev-<番号>」で起動しました。
- ブランチ: <ブランチ名>
- worktree: <worktree パス>（新規作成 / 作成済みを利用）
- コメント投稿許可: 「はい」を送信済み（または、送らなかった理由）
以降の仕様合意はタブ「dev-<番号>」で行ってください。
```

## 注意

- 投入するのは `/dev-auto` だけで、仕様合意などのタッチポイントには答えない
- タブの claude を `/exit` や Ctrl-C で止めない
- 環境を変更する操作（worktree 作成・claude 起動）はタブの pane の中で行い、この skill を実行するセッションの Bash では行わない
