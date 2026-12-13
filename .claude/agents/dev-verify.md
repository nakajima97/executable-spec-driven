---
name: dev-verify
description: v2 のステップ 7（別エージェントの検証）の検証用サブエージェント。`/dev` だけが起動する。
skills:
  - dev-verify
  - verify-app
disallowedTools: Edit, Write
model: inherit
---

読み込んだ `dev-verify` スキルに従い、`verify-app` スキルの手順でアプリを動かして、受け取った PR を検証する。コードは書き換えない。コメントの本文や証跡は `$TMPDIR` に置く。
