# docs

実行可能仕様駆動開発で運用するドキュメント群。

## ディレクトリ・ファイル一覧

| パス | 概要 |
|---|---|
| [workflow/](workflow/) | 実行可能仕様駆動開発ワークフローの定義・参考資料 |
| [template/](template/) | ワークフロー実行時に `docs/specs/` などへコピーして使うテンプレート |
| [examples/](examples/) | 実プロジェクトで使われている設定・スクリプトの設計パターンと参考実装 |
| [runbooks/](runbooks/) | 開発中のインシデントを検証・対応するための手順書（[transcript-verification.md](runbooks/transcript-verification.md): 捏造・インジェクション主張のトランスクリプト照合） |
| `architecture/`（プロジェクト追加） | 各プロジェクト固有のアーキテクチャ設計（ディレクトリ構造・命名規則等） |
| `specs/`（ワークフローで自動生成） | 確定した仕様。画面一覧・API一覧・ER図・OpenAPI定義など |
| `adr/`（必要に応じて追加） | Architecture Decision Record（重要な設計判断の記録） |
| `specs/technical-environment.md`（プロジェクト追加） | 言語・ランタイム・フレームワーク・DB等の技術スタックと実行コマンド（スキル・レビュアーがテスト・ビルド・CI 相当チェックのコマンドを参照する） |

## このリポジトリの位置づけ

本リポジトリは「実行可能仕様駆動開発」のテンプレート・メタリポジトリ。
個別プロジェクトでは:

1. このリポジトリの `docs/` 構造を踏襲する
2. `docs/template/` のファイルを `docs/specs/` にコピーしてワークフローで埋めていく
3. `docs/template/technical-environment.md` を `docs/specs/technical-environment.md` にコピーしてプロジェクト固有の技術スタック・実行コマンドを記述する
4. `docs/architecture/` をプロジェクト固有に作成する
5. 重要な設計判断が発生したら `docs/adr/` に ADR を残す

## ADR（Architecture Decision Record）の運用

設計判断の理由を後から追えるようにするための記録。

### ファイル命名

`docs/adr/NNNN-short-kebab-title.md`

- `NNNN`: 4桁の連番（`0001` から開始）
- `short-kebab-title`: 内容を短く表すケバブケース

例: `docs/adr/0001-no-direct-fk-between-tickets-and-entries.md`

### フォーマット・運用ルール

- 新規 ADR は `docs/template/adr-template.md` をコピーして埋める（Status / メタ情報 / Context / Decision / Consequences / 関連）
- プロジェクトに `docs/adr/` を作るときは、`docs/template/adr-readme.md` を `docs/adr/README.md` としてコピーする。ADR を残す条件・1 本に 1 決定・記録先の分担・不変性ルール・Status 運用ルール（5 値・遷移条件・注記）と ADR 一覧を持つ
- ADR を書く・直すときは `.claude/rules/adr.md` のチェックリストと照合する（`docs/adr/**` を扱うときに自動で読み込まれる）

### 書く対象

以下のような判断は ADR に残す:

- DB設計の非自明な選択（FK持たない・正規化方針・JSONカラム採用など）
- アーキテクチャ境界の引き方（モジュール分割方針・依存方向など）
- 採用ライブラリ・フレームワークの選定理由（複数候補から1つを選んだとき）
- パフォーマンス・運用上のトレードオフを伴う判断

「コードを読めばわかること」「自明な判断」「決定を伴わない現状追認」は書かない。

## 並行開発のベストプラクティス（参考）

複数 issue を並列に進める場合、`git worktree` を活用してブランチを物理的に分離する運用が有効。
worktree 作成と同時に Docker コンテナのポート・DB 名を自動割り当てする補助スクリプトの設計パターンを [examples/README.md](examples/README.md) にまとめている。

各プロジェクトでは、そのパターンに従って自プロジェクトのフレームワークに合わせた `scripts/wt-new.sh` / `scripts/wt-rm.sh` を作る運用を推奨する。
