# docs

実行可能仕様駆動開発で運用するドキュメント群。

`templates/` だけを `install.sh` が導入先に配る。それ以外は、このリポジトリ自身のドキュメントで、導入先には配らない。

## ディレクトリ・ファイル一覧

| パス | 導入先に配るか | 概要 |
|---|---|---|
| [templates/](templates/) | 配る（同じパスに置く） | 各種ドキュメントのテンプレート。 |
| [scripts/](scripts/) | 配らない | worktree作成用スクリプトの参考実装（Laravel・Sail 前提）。`templates/wt-setup.sh` を書くときの参考にする。 |
| [references.md](references.md) | 配らない | この開発手法を考えるときに参考にしたサイト。 |


## このリポジトリの位置づけ

本リポジトリは「実行可能仕様駆動開発」のテンプレート・メタリポジトリ。

## 並行開発のベストプラクティス（参考）

複数 issue を並列に進める場合、`git worktree` を活用してブランチを物理的に分離する運用が有効。

worktree の作成は `scripts/start-issue.sh` が行う。各プロジェクトでは、`templates/wt-setup.sh` を参考に、自プロジェクトのフレームワークに合わせた `scripts/wt-setup.sh`（依存のインストール、ポート・DB を worktree ごとに分ける処理）を作る運用を推奨する。
