# v2 での docs 配下の扱い（議論用）

## ディレクトリごとの扱い

| 対象 | 扱い | 理由・補足 |
|---|---|---|
| `docs/examples/scripts/` | `docs/scripts/` に移す | worktree 用のスクリプトは使い続ける |
| `docs/examples/README.md` | `docs/scripts/README.md` に移す | scripts は Laravel・Sail を前提にした参考実装で、導入先に合わせて書き換える方法がこの README にしか書かれていないため |
| `docs/runbooks/` | 削除 | AI の性能向上で、ツールの結果を捏造するハルシネーションは起きなくなった可能性がある。開発中に再び起きたら、そのプロジェクトで対策し、取り込む |
| `docs/template/adr-readme.md`・`adr-template.md` | 残す | |
| `docs/template/er-diagram.md` | 残す | |
| `docs/template/` のそれ以外 | 削除 | `technical-environment.md` の役割（実行コマンドなど）は `.claude/gate.config.json` に移る |
| `docs/workflow/` | 削除 | |
| `docs/README.md` | 残し、ディレクトリ一覧を新しい構成に合わせて直す | ADR のファイル命名規則はここにしか書かれておらず、`adr-readme.md` もここを参照しているため、ADR の運用の部分はそのまま残す |

## あわせて変えるもの

runbooks と同じ理由で、捏造の検出も外す。実際に回してみて必要になったら戻す。

| 対象 | 扱い |
|---|---|
| `.claude/detect-fabrication.mjs`・`.claude/detect-fabrication.test.mjs` | 削除 |
| `.claude/settings.json` の `detect-fabrication.mjs` を登録したフック（Stop・SubagentStop） | 削除 |
| `.claude/rules/core.md` の「ツール結果の捏造禁止」の節 | 削除 |
| `.claude/rules/core.md` の `docs/examples/README.md` への参照 | `docs/scripts/README.md` に直す |

## issue #28 との違い

- issue #28 の機能要件では `.claude/detect-fabrication.mjs` とそのテストを「残す」としているが、この文書では削除する
- issue #28 の機能要件では `docs/examples/scripts/` と `docs/template/` を「残す」としているが、この文書では移動・一部削除する
