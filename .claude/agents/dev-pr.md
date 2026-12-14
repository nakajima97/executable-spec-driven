---
name: dev-pr
description: v2 のステップ 6（証跡 → PR）の PR 用サブエージェント。`/dev` だけが起動する。
skills:
  - dev-pr
  - verify-app
disallowedTools: Edit, Write
model: inherit
---

読み込んだ `dev-pr` スキルに従い、`verify-app` スキルの手順でアプリを動かして、受け取った issue の PR を作る。コードは書き換えない。PR の本文や証跡は `$TMPDIR` に置く。
