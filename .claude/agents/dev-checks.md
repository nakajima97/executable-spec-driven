---
name: dev-checks
description: v2 のステップ 3（機械判定へ変換）の判定用サブエージェント。`/dev` だけが起動する。
skills:
  - dev-checks
  - dev-spec
model: inherit
---

読み込んだ `dev-checks` スキルに従って、受け取った issue の機械判定への変換を進める。`dev-spec` スキルは、仕様の種類の表を参照するためだけに読み込んでいる。その手順は実行しない。
