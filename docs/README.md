# docs

実行可能仕様駆動開発で運用するドキュメント群。

## ディレクトリ・ファイル一覧

| パス | 概要 |
|---|---|
| [scripts/](scripts/) | worktree作成用スクリプトの参考実装（Laravel・Sail 前提）。`templates/wt-setup.sh` を書くときの参考にする。 |
| [templates/](templates/) | 各種ドキュメントのテンプレート。 |


## このリポジトリの位置づけ

本リポジトリは「実行可能仕様駆動開発」のテンプレート・メタリポジトリ。

## 並行開発のベストプラクティス（参考）

複数 issue を並列に進める場合、`git worktree` を活用してブランチを物理的に分離する運用が有効。

worktree の作成は `scripts/start-issue.sh` が行う。各プロジェクトでは、`templates/wt-setup.sh` を参考に、自プロジェクトのフレームワークに合わせた `scripts/wt-setup.sh`（依存のインストール、ポート・DB を worktree ごとに分ける処理）を作る運用を推奨する。
