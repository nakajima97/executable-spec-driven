---
name: find-refactoring
description: 既存のコードを全行読み、`docs/coding-standards/` の規約に従っていない箇所を探して、規約ごとにリファクタの issue を起票する。人間が `/find-refactoring [対象を絞る記述]` で起動する。振る舞いを固定する結合テストが通っていない箇所・直すのに仕様のファイルの変更が要る箇所・open の issue と重複するものは起票しない。起票した issue の修正は `/refactor` が行う。
argument-hint: "[対象を絞る記述（パス・glob・「認証まわり」など）]"
disable-model-invocation: true
---

# find-refactoring

対象のコードを全行読み、`docs/coding-standards/` の規約に従っていない箇所を探す。リファクタで直せるものだけを、規約 1 つにつき 1 つの issue にする。

起票した issue は `/refactor` が、結合テストを変えずに直す。そのため、ここで起票するのは「結合テストで振る舞いが固定されていて、仕様のファイルを変えずに直せる」ものだけにする。そうでないものを起票すると、`/refactor` が振る舞いを変えたかを確かめられないか、ゲートで必ず不合格になる。

## 始める前

次のどれかが欠けていたら、何が足りないかを示して止まる。

1. `docs/coding-standards/` に規約のファイル（`*.md`）がある。書き方は `docs/templates/coding-standards/README.md`
2. `.claude/gate.config.json` の `checks` に `coverage:int` がある。結合テストをカバレッジ付きで実行し、LCOV 形式の結果を `coverage/lcov.info` に出力するコマンドにする。コマンドは言語・テストのツールごとに違うので、プロジェクトで設定してもらう（例: `npx vitest run --project int --coverage.enabled --coverage.reporter=lcov --coverage.reportsDirectory=coverage`）
3. 作業ツリーに変更がない（`git status --porcelain` が空）。issue に書く行番号を、コミットされたコードと一致させるため

調べたコミット（`git rev-parse HEAD`）を控える。issue に書く。

## 1. 規約を読む

`docs/coding-standards/` の規約のファイルをすべて読み、規約の見出しを「`<ファイルのパス>#<見出し>`」の形で一覧にする。issue はこの形で規約を指す。

## 2. 対象を決める

```bash
node .claude/skills/find-refactoring/scripts/list-targets.mjs [<glob> ...]
```

- 引数がなければ glob を渡さない（全ファイルが対象）
- 引数があれば、glob に直して渡す。パスや glob はそのまま、「認証まわり」のような言葉なら、該当するディレクトリを調べて glob にする
- スクリプトは、仕様（`specPatterns`）・テスト・`.claude/`・`.github/`・`docs/`・`.gitattributes` で生成コードとされたファイル・バイナリを除く。仕様とテストを除くのは、変えると振る舞いの固定が崩れ、リファクタで直せないため

出力のファイル数・合計行数・除いたファイルの数（理由ごと）を人間に見せ、この範囲で調べてよいかを確かめる。引数を glob に直したときは、その glob も見せる。範囲を直したいと言われたら、glob を直してやり直す。

## 3. 全行を読む

確かめた一覧のファイルを、読み取り担当のサブエージェントに分けて読ませる。1 つのコンテキストに入りきらない量でも、読み飛ばしを出さないため。

- 1 人あたり合計 3,000 行程度になるように分ける。1 つのファイルは分けない。同じディレクトリのファイルはなるべく同じ人に渡す（周りのコードを踏まえて判断できるように）
- `general-purpose` のサブエージェントを、まとめて並列に起動する。最初のメッセージには、[references/scan.md](references/scan.md) のパス（読んで従うように伝える）・規約のファイルのパスの一覧・担当するファイルのパスと行数の一覧だけを書く。規約の中身や、違反の見当をこちらから書き足さない（判断を誘導しないため）
- 返ってきた結果を、担当ごとに `$TMPDIR/find-refactoring/<番号>.json` に保存する

全員が返ったら、一覧のすべてのファイルが、いずれかの結果の `read` に一覧と同じ行数で入っているかを確かめる。足りないファイルがあれば、そのファイルだけを新しいサブエージェントに読ませる。2 回やり直しても読めないファイルは、最後の報告に「読めなかったファイル」として書く。

## 4. 振り分ける

すべての結果の `violations` を 1 つにまとめ、それぞれに通し番号の `id` を振る。

**仕様のファイルの変更が要るもの**: `needsSpecChange` が `true` の違反は「対象外」にする。仕様の置き場所にファイルを足す・変える変更（例: 共通の presentational コンポーネントの切り出し）は振る舞いの仕様を変えることになり、人間が承認する `/dev` の流れで扱うため。

**結合テストで固定されていないもの**: 残りの違反を、カバレッジで判定する。

```bash
# checks の coverage:int のコマンドを、そのまま実行する
<coverage:int のコマンド>
node .claude/skills/find-refactoring/scripts/covered.mjs --violations "$TMPDIR/find-refactoring/violations.json"
```

`--violations` には `[{ "id", "path", "start", "end" }]` の JSON を渡す。`status` が `covered` のものだけを起票の候補にし、ほかは「見送り」にする。`uncovered`（通っていない行がある）・`no-data`（実行される行がない。型の宣言だけ、など）・`not-in-report`（カバレッジにファイルがない）は、どれも振る舞いが結合テストで固定されているとは言えないため。カバレッジのコマンドが失敗したら、出力を見せて止まる。

## 5. issue にまとめる

起票の候補を、規約（`rule`）ごとにまとめる。規約 1 つにつき issue 1 つにし、違反が多くても分けない。

規約ごとに、違反箇所を通っている結合テストのファイルを探す。結合テスト（`specPatterns` のうちテストのもの）の中から、違反箇所のファイルや、そのファイルを使う画面・API を呼んでいるものを grep で探し、読んで確かめる。

## 6. 重複を確かめる

```bash
gh issue list --state open --label refactor --limit 500 --json number,title,body
```

候補ごとに、open の issue と重複していないかを判断する。同じ規約について、違反箇所が重なる issue が open なら重複とし、起票しない。その issue が直された後に、もう一度 `/find-refactoring` を実行すれば、残りの箇所が拾われる。close 済みの issue とは比べない（例外として認めた箇所は、コードのコメントに書かれているため）。

## 7. 起票する

ラベル `refactor` がなければ作る（`gh label create refactor --description "規約に従うためのリファクタ"`）。

候補ごとに、`.github/ISSUE_TEMPLATE/refactor.md` の見出しに沿って本文を書き、起票する。

- タイトル: `リファクタ: <規約の見出し>`
- 違反している規約: `[<ファイル>#<見出し>](<ファイル>#<見出し>)` を 1 つ
- 違反箇所: 1 行目に「`<調べたコミットの SHA>` 時点」と書き、箇所ごとに `` `<パス>:<開始行>-<終了行>` <規約のどこに反しているか> `` の箇条書き
- 振る舞いを固定しているテスト: 5 で見つけた結合テストのファイルの箇条書き
- 完了条件: 違反箇所ごとに規約に従った状態を書き、最後に「結合テストを変えずにゲートに合格する」を入れる
- テンプレートの HTML コメント（`<!-- -->`）は消す

```bash
gh issue create --title "<タイトル>" --label refactor --body-file "$TMPDIR/find-refactoring/issue-<番号>.md"
```

## 8. 報告する

次の形で人間に報告する。

```markdown
## find-refactoring の結果
調べたコミット: <SHA> / 対象: <ファイル数> ファイル・<行数> 行

### 起票した issue
- #<番号> <タイトル>（<違反箇所の数> 箇所）

### 重複のため起票しなかったもの
- <規約> → #<重複した issue の番号>

### 見送り（結合テストで固定されていない）
結合テストを足してから、もう一度 `/find-refactoring` を実行すると起票される。
- `<パス>:<行>` <規約> <status>

### 対象外（仕様のファイルの変更が要る）
`/dev` で扱う場合は `/create-issue` で起票する。
- `<パス>:<行>` <規約> <理由>

### 読めなかったファイル
- <パス>（なければ「なし」）
```
