---
description: ADR（docs/adr/）を書く・直すときのチェックリストと照合手順
paths: ["docs/adr/**"]
---

# ADR を書く・直すときのルール

ADR を新規作成する・既存の ADR を直すときは、書く前に [docs/adr/README.md の「ADR の作成方針」](../../docs/adr/README.md#adr-の作成方針)と「[Status 運用ルール](../../docs/adr/README.md#status-運用ルール)」を読む（`docs/adr/README.md` が無いプロジェクトでは、ひな型の [docs/template/adr-readme.md](../../docs/template/adr-readme.md) をコピーして作る）。

## チェックリスト

- [ ] [ADR を残す条件](../../docs/adr/README.md#adr-を残す条件)の 2 つ（後から覆すコストが高い / specs と実装コードからは理由・採らなかった選択肢を復元できない）を**両方**満たすか。決定を伴わない現状追認になっていないか
- [ ] [1 本の ADR に記録する決定](../../docs/adr/README.md#1-本の-adr-に記録する決定)が 1 つか。独立に覆りうる別の決定が混ざっていないか
- [ ] 数値・パラメータ・ディレクトリ構成・ファイルパス・管理対象の一覧・設定値・コマンドなど、[記録先の分担](../../docs/adr/README.md#記録先の分担adr-に書かないもの)で他ドキュメントに書くものを転記していないか（リンクで参照する）
- [ ] 公開後（main にマージ済み）の ADR の `Context` / `Decision` / `Consequences` を編集していないか（[不変性ルール](../../docs/adr/README.md#不変性ルール)。許される例外だけか）。決定を変えるなら新しい ADR を作り、旧 ADR を Superseded にしたか（[決定の一部を変える場合](../../docs/adr/README.md#決定の一部を変える場合)）
- [ ] テンプレート（`docs/template/adr-template.md`）から作った場合、冒頭の「作成前に読む」引用ブロックを削除したか
- [ ] `## Status` 行と[一覧](../../docs/adr/README.md#一覧)テーブルの Status 列が同じ文字列か。注記は[Status の注記](../../docs/adr/README.md#status-の注記)で許されたものだけか

## 照合手順

ADR を書き終えたら（コミット前に）、次の手順で照合する。

1. 書いた・直した ADR の差分（新規なら全文）を読み直す
2. 上のチェックリストの各項目について、リンク先の作成方針の節を読み、差分が満たすかを 1 項目ずつ判定する
3. 満たさない項目があれば直し、直した後に 1 からやり直す
4. 照合の結果（各項目の判定）を、作業報告や PR 本文で示せるようにしておく
