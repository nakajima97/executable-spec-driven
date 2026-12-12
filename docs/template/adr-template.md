> **作成前に読む（ADR を書き終えたらこの引用ブロックは削除する）**
>
> [ADR の作成方針](README.md#adr-の作成方針)を確認し、書き終えたら [.claude/rules/adr.md](../../.claude/rules/adr.md) のチェックリストと照合する。
>
> - [ ] [ADR を残す条件](README.md#adr-を残す条件)（覆すコストが高い / specs と実装からは理由を復元できない）を両方満たす
> - [ ] [1 本の ADR に記録する決定](README.md#1-本の-adr-に記録する決定)が 1 つだけ
> - [ ] [記録先の分担](README.md#記録先の分担adr-に書かないもの)で他ドキュメントに書くもの（数値・パラメータ・ディレクトリ構成・ファイルパス・調査結果など）を転記せず、リンクで参照している
> - [ ] [不変性ルール](README.md#不変性ルール)を守る（main にマージした後は Context / Decision / Consequences を編集しない。決定を変えるときは新しい ADR を作成し、旧 ADR を Superseded にする）
> - [ ] `## Status` 行と[一覧](README.md#一覧)テーブルの Status 列が同じ文字列

# ADR-NNNN: <意思決定のタイトル>

## Status
Proposed | Accepted | Deprecated | Superseded | On Hold
<!-- 各値の意味・遷移条件は docs/adr/README.md の「Status 運用ルール」節を参照（ひな型: docs/template/adr-readme.md） -->

## メタ情報
- 作成日: YYYY-MM-DD
- 実装状況: 未実装 | 一部実装済み | 実装済み

## Context
なぜこの意思決定が必要になったのか。
背景、課題、制約条件を、決定した時点の事実として書く。
<!-- 以後に仕様・実装が変わってもこの節は更新しない -->

## Decision
最終的に何を決定したか。採用技術・方式・構成を明確に書く。
あわせて、検討した代替案と、それを採らなかった理由を書く。
<!-- 「何を採らなかったか」は仕様書・実装コードから復元できないため、ADR に残す中心的な情報 -->
<!-- 具体的な数値・パラメータは docs/specs/ を正とし、ここではリンクで参照する -->

## Consequences
### メリット
-

### デメリット
-

## 関連
<!-- 関連する ADR・issue・調査資料へのリンク（任意） -->
-
